import {
  ConversationContext,
  EntryProof,
  MegaskabaConversation,
} from "../common/types.ts";
import {
  EXPECTED_IMAGE_MESSAGE,
  IMAGE_PROOF_MESSAGE,
} from "../common/constants.ts";

/**
 * Waits for the first proof photo. Telegram delivers an album as separate
 * messages, so the rest of an album is added by the albumPhoto handler.
 */
export async function image(
  conversation: MegaskabaConversation,
  ctx: ConversationContext,
): Promise<EntryProof> {
  await ctx.reply(IMAGE_PROOF_MESSAGE);

  while (true) {
    const { msg } = await conversation.waitFor("msg");
    // Telegram lists the sizes of a photo from smallest to largest
    const fileId = msg.photo?.at(-1)?.file_id;

    if (fileId) {
      return {
        fileIds: [fileId],
        caption: msg.caption ?? null,
        mediaGroupId: msg.media_group_id ?? null,
      };
    }

    await ctx.reply(EXPECTED_IMAGE_MESSAGE);
  }
}
