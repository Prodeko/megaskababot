import { Filter, NextFunction } from "grammy";

import type { MegaskabaContext } from "../common/types.ts";
import { addAlbumPhoto } from "../entries.ts";

/**
 * Adds the remaining photos of an album to the entry that was created from the
 * album's first photo. Other photos are passed on to the conversations.
 */
const albumPhoto = async (
  ctx: Filter<MegaskabaContext, "message:photo">,
  next: NextFunction,
) => {
  const { media_group_id: mediaGroupId, photo, caption } = ctx.message;
  if (!mediaGroupId) return await next();

  const added = await addAlbumPhoto({
    userId: ctx.from.id,
    mediaGroupId,
    fileId: photo.at(-1)!.file_id,
    caption: caption ?? null,
  });
  if (!added) await next();
};

export default albumPhoto;
