import _ from "lodash";

import type {
  Entry,
  EntryWithUser,
  MegaskabaContext,
  PrivateCallbackMegaskabaContext,
  PrivateCommandMegaskabaContext,
} from "../common/types.ts";
import { formatEntry, formatEntryWithUser } from "../common/utils.ts";
import { isBigInteger, isEntry } from "../common/validators.ts";
import {
  amountToValidate,
  entriesCSVPath,
  fileIdsForUserId,
  fileIdsForUsername,
  getEntriesByUserId,
  getEntriesByUsername,
  getEntry,
  getRandomNotValidEntry,
  removeEntry,
  saveEntriesAsCSV,
  setEntryDoublePoints,
  setEntryValidation,
  updateEntry,
} from "../entries.ts";
import { confirmationKeyboard, validationKeyboard } from "../keyboards.ts";
import { ChatTypeContext, InputMediaBuilder } from "grammy";
import { InputFile } from "grammy/types";
import { prisma } from "../../prisma/client.ts";
// @ts-types="generated/index.d.ts"
import { Setting } from "generated/index.js";

const admins = new Set();
const underValidation = new Map<number, number>();
const removeConsideration = new Map<number, number>();

// Telegram's limit for captions sent by bots
const MAX_CAPTION_LENGTH = 1024;

// Emojis take up several units of Telegram's limit, so _.truncate, which counts
// each of them as one character, could leave the caption too long.
const truncateCaption = (caption: string) =>
  caption.length <= MAX_CAPTION_LENGTH
    ? caption
    // toWellFormed replaces an emoji that was cut in half
    : `${caption.slice(0, MAX_CAPTION_LENGTH - 1).toWellFormed()}…`;

/**
 * Builds the album of an entry's photos. Telegram shows the caption below the
 * whole album when only the first photo has one.
 */
const entryPhotos = (
  { fileIds, caption }: { fileIds: string[]; caption: string | null },
) =>
  fileIds.map((id, i) =>
    InputMediaBuilder.photo(
      id,
      i === 0 && caption ? { caption: truncateCaption(caption) } : {},
    )
  );

const performPistokoe = async (
  ctx: ChatTypeContext<MegaskabaContext, "private">,
) => {
  const entry = await getRandomNotValidEntry();
  const chatId = ctx!.chat!.id;

  if (!chatId) throw new Error("No chat id found");
  if (!entry) return await ctx.reply("No entries found");
  if (!isEntry(entry)) return await ctx.reply("Found entry is not an entry?");

  underValidation.set(chatId, entry.id);

  await notValidated(ctx);

  await ctx.replyWithMediaGroup(entryPhotos(entry));

  await ctx.reply(
    formatEntryWithUser(entry as unknown as EntryWithUser),
    { parse_mode: "HTML", reply_markup: validationKeyboard },
  );
};

export const validate = async (
  ctx: PrivateCommandMegaskabaContext,
) => {
  if (!admins.has(ctx.from.id)) return;

  const args = ctx.message.text.split(" ");

  if (args.length <= 1) {
    return await ctx.reply(
      "Please give the id of entry to validate as an argument (eg. /validate 10)",
    );
  }

  const possibleNum = Number.parseInt(args[1]);

  if (Number.isNaN(possibleNum)) {
    return await ctx.reply("Given id is not a number!");
  }

  const entry = await getEntry(possibleNum);
  if (!entry) return await ctx.reply("No such entry");

  underValidation.set(ctx.chat.id, entry.id);

  await ctx.replyWithMediaGroup(entryPhotos(entry));

  await ctx.reply(
    formatEntryWithUser(entry as unknown as EntryWithUser),
    { parse_mode: "HTML", reply_markup: validationKeyboard },
  );
};

export const notValidated = async (
  ctx: ChatTypeContext<MegaskabaContext, "private">,
) => {
  const notValidated = await amountToValidate();
  await ctx.reply(`Number of entries not validated: ${notValidated}`);
};

export const pistokoe = async (ctx: PrivateCommandMegaskabaContext) => {
  if (!admins.has(ctx.from.id)) return;
  console.log("pistokoe");
  await performPistokoe(ctx);
};

export const invalid = async (
  ctx: PrivateCallbackMegaskabaContext,
  next: () => Promise<void>,
) => {
  if (!admins.has(ctx!.from!.id)) return;

  const entryId = underValidation.get(ctx!.chat!.id);
  if (!entryId) return;

  await setEntryValidation(entryId, false);

  await ctx.reply("Marked invalid");
  await performPistokoe(ctx);
  await next();
};

export const validx = async (
  doublePoints: boolean,
  ctx: PrivateCallbackMegaskabaContext,
  next: () => Promise<void>,
) => {
  if (!admins.has(ctx!.from!.id)) return;

  const entryId = underValidation.get(ctx!.chat!.id);
  if (!entryId) return;

  await setEntryValidation(entryId, true);
  await setEntryDoublePoints(entryId, doublePoints);

  await ctx.reply(`Marked valid${doublePoints ? " (2️⃣x)" : ""}`);
  await performPistokoe(ctx);
  await next();
};

export const valid1x = async (
  ctx: PrivateCallbackMegaskabaContext,
  next: () => Promise<void>,
) => {
  await validx(false, ctx, next);
};

export const valid2x = async (
  ctx: PrivateCallbackMegaskabaContext,
  next: () => Promise<void>,
) => {
  await validx(true, ctx, next);
};

export const adminLogin = async (
  ctx: ChatTypeContext<MegaskabaContext, "private">,
  next: () => Promise<void>,
) => {
  const userId = ctx.chatId;
  admins.add(userId);
  await ctx.reply(
    `You are now an admin! Possible commands:
			/csv - get all entries in csv  
			/pistokoe - validate entries 
			/remove [entry id] - remove one entry 
			/numtovalidate - number of entries not yet validated 
			/allphotos [user id or username] - gets all uploaded photos by user 
			/allentries [user id or username] - gets all entries by user
			/updatedistance [entry id] [distance] - sets a new distance on an entry 
			/resetvalidation [entry id] - resets the validation of entry 
			/validate [entry id] - starts validation from specific entry
			/archive <on/off> - toggles archive mode (on = new entries disabled, off = new entries enabled)`,
  );
  await next();
};

export const archive = async (
  ctx: ChatTypeContext<MegaskabaContext, "private">,
  next: () => Promise<void>,
) => {
  // TODO: refactor this horrible mess
  if (!admins.has(ctx!.from!.id)) return;
  const modeInput = ctx.match;
  const parsedMode = typeof modeInput === "string"
    ? modeInput.toLocaleLowerCase()
    : null;

  console.log("archive");
  try {
    if (parsedMode === "on") {
      await prisma.applicationSettings.upsert({
        where: { setting: Setting.ARCHIVE_MODE },
        update: { value: "true" },
        create: { setting: Setting.ARCHIVE_MODE, value: "false" },
      });
      await ctx.reply(`Archive: true`);
    } else if (parsedMode === "off") {
      await prisma.applicationSettings.upsert({
        where: { setting: Setting.ARCHIVE_MODE },
        update: { value: "false" },
        create: { setting: Setting.ARCHIVE_MODE, value: "false" },
      });
      await ctx.reply(`Archive: false`);
    } else if (parsedMode == null || parsedMode === "") {
      const existingValue = (await prisma.applicationSettings.findUnique({
        where: { setting: Setting.ARCHIVE_MODE },
      }))?.value ?? "false";
      const newValue = existingValue === "false" ? "true" : "false";
      await prisma.applicationSettings.upsert({
        where: { setting: Setting.ARCHIVE_MODE },
        update: {
          value: newValue,
        },
        create: { setting: Setting.ARCHIVE_MODE, value: "false" },
      });
      await ctx.reply(`Archive: ${newValue}`);
    } else {
      return await ctx.reply("Didn't understand, please try again.");
    }
  } catch (e) {
    console.error(e);
    await next();
  }
};

export const allPhotosFromUser = async (
  ctx: PrivateCommandMegaskabaContext,
) => {
  if (!admins.has(ctx!.from!.id)) return;
  const args = ctx.message.text.split(" ");

  if (args.length <= 1) {
    return await ctx.reply(
      "Please give the id or username to get all photos from as an argument (eg. /allphotos mediakeisari)",
    );
  }

  const possibleNum = Number.parseInt(args[1]);

  let allFileIds: string[] | null;
  if (isBigInteger(possibleNum)) {
    allFileIds = await fileIdsForUserId(possibleNum);
  } else {
    allFileIds = await fileIdsForUsername(args[1]);
  }

  if (!allFileIds) return await ctx.reply("No such user 👀");

  const chunks = _.chunk(
    allFileIds.map((f) => InputMediaBuilder.photo(f)),
    10,
  );

  chunks.forEach(async (chunk) => {
    try {
      await ctx.replyWithMediaGroup(chunk);
    } catch (e) {
      console.log(e);
      await ctx.reply("Possibily invalid fileId");
    }
  });

  if (chunks.length === 0) {
    await ctx.reply("No photos found");
  }
};

export const allEntriesFromUser = async (
  ctx: PrivateCommandMegaskabaContext,
  next: () => Promise<void>,
) => {
  if (!admins.has(ctx!.from!.id)) return;

  const args = ctx.message.text.split(" ");

  if (args.length <= 1) {
    return await ctx.reply(
      "Please give the id or username to get all entries from as an argument (eg. /allentries mediakeisari)",
    );
  }

  const possibleNum = Number.parseInt(args[1]);

  let entries: Entry[];
  if (!Number.isNaN(possibleNum) && isBigInteger(possibleNum)) {
    entries = await getEntriesByUserId(possibleNum);
  } else {
    entries = await getEntriesByUsername(args[1]);
  }

  if (!entries) return await ctx.reply("No such user 👀");

  const chunks = _.chunk(
    entries.map((e) => formatEntry(e, true)),
    10,
  );

  for (const chunk of chunks) {
    await ctx.reply(chunk.join("\n\n"));
  }
  await next();
};

export const confirmedRemove = async (
  ctx: PrivateCallbackMegaskabaContext,
  next: () => Promise<void>,
) => {
  if (!admins.has(ctx.from.id)) return;

  const entryId = removeConsideration.get(ctx.chat.id);
  if (!entryId) return;
  await removeEntry(entryId);
  removeConsideration.delete(ctx.chat.id);

  await ctx.reply("Removed entry!");
  await next();
};

export const cancelRemove = async (
  ctx: PrivateCallbackMegaskabaContext,
  next: () => Promise<void>,
) => {
  if (!admins.has(ctx.from.id)) return await next();
  removeConsideration.delete(ctx.chat.id);
  await ctx.reply("Canceled");
  await next();
};

export const remove = async (
  ctx: PrivateCommandMegaskabaContext,
) => {
  if (!admins.has(ctx.from.id)) return;

  const args = ctx.message.text.split(" ");
  if (args.length <= 1) {
    return await ctx.reply(
      "Please give the id to remove as an argument (eg. /remove 10)",
    );
  }

  const idToRemove = Number.parseInt(args[1]);

  if (isNaN(idToRemove)) return await ctx.reply("Given id is not a number!");

  const entry = await getEntry(idToRemove);
  if (entry != null) {
    removeConsideration.set(ctx.chat.id, entry!.id);
    await ctx.replyWithMediaGroup(entryPhotos(entry));
    await ctx.reply(
      // TODO: Remove type cast
      formatEntryWithUser(entry as unknown as EntryWithUser),
      { parse_mode: "HTML" },
    );
    await ctx.reply("Do you want to remove this entry?", {
      reply_markup: confirmationKeyboard,
    });
  } else {
    console.log(
      `Tried to find entry with id ${idToRemove} but did not find it.`,
    );
    await ctx.reply("No such entry");
  }
};

export const csv = async (
  ctx: PrivateCommandMegaskabaContext,
  next: () => Promise<void>,
) => {
  if (!admins.has(ctx.from.id)) return;

  try {
    await saveEntriesAsCSV();
    const document = new InputFile(entriesCSVPath);
    await ctx.replyWithDocument(document);
  } catch (e) {
    console.error(e);
    await next();
  }
};

export const resetValidation = async (
  ctx: PrivateCommandMegaskabaContext,
  next: () => Promise<void>,
) => {
  if (!admins.has(ctx.from.id)) return;

  const args = ctx.message.text.split(" ");
  if (args.length <= 1) {
    return await ctx.reply(
      "Please give the id to update as an argument (eg. /resetvalidation 10)",
    );
  }

  const idToReset = Number.parseInt(args[1]);

  if (isNaN(idToReset)) return await ctx.reply("Given id is not a number!");

  try {
    const entry = await updateEntry(idToReset, {
      valid: null,
    });
    await ctx.reply(
      `Resetted valdation for entry ${entry.id}: 
				${formatEntry(entry as unknown as Entry)}`,
    );
  } catch (e) {
    console.log(e);
    await ctx.reply("That did not work! (Most likely there is no such entry)");
  }
  await next();
};

export const setDistance = async (
  ctx: PrivateCommandMegaskabaContext,
  next: () => Promise<void>,
) => {
  if (!admins.has(ctx.from.id)) return;

  const args = ctx.message.text.split(" ");
  if (args.length <= 2) {
    return await ctx.reply(
      "Please give the id to update and new distance as an argument (eg. /setdistance 10 10.4)",
    );
  }

  const idToUpdate = Number.parseInt(args[1]);
  const distance = Number.parseFloat(args[2].replace(",", "."));

  if (isNaN(idToUpdate) || isNaN(distance) || !(idToUpdate && distance)) {
    return await ctx.reply("Either of the given arguments is not a number!");
  }

  try {
    const entry = await updateEntry(idToUpdate, {
      distance,
    });
    await ctx.reply(
      `Updated distance for entry ${entry.id}: 
				${formatEntry(entry as unknown as Entry)}`,
    );
  } catch (e) {
    console.log(e);
    await ctx.reply("That did not work! (Most likely there is no such entry)");
  }
  await next();
};

export const stopValidation = async (
  ctx: PrivateCallbackMegaskabaContext,
  next: () => Promise<void>,
) => {
  await underValidation.delete(ctx!.chat!.id);
  await next();
};
