import {
  CallbackQueryContext,
  ChatTypeContext,
  CommandContext,
  Context,
  SessionFlavor,
} from "grammy";
import type { GUILDS, SPORTS } from "./constants.ts";
import { Conversation, ConversationFlavor } from "@grammyjs/conversations";

export type Phase = "year" | "guild" | "dist" | "proof" | "sport";
type GuildTuple = typeof GUILDS;
export type Guild = GuildTuple[number];
// TODO split these to their own categories
type SportTuple = typeof SPORTS;
export type Sport = SportTuple[number];
export type Validation = "Valid" | "Invalid" | "Stop validation";

interface YearPhase {
  phase: "year";
  year: number;
}

interface GuildPhase {
  phase: "guild";
  year: number;
  guild: Guild;
}

interface SportPhase {
  phase: "sport";
  sport: Sport;
}

interface DistPhase {
  phase: "dist";
  sport: Sport;
  distance: number;
}

interface ProofPhase {
  phase: "proof";
  sport: Sport;
  distance: number;
  fileIds: string[];
}

export type State =
  | YearPhase
  | GuildPhase
  | SportPhase
  | DistPhase
  | ProofPhase;

export type UserWithoutTime = {
  telegramUserId: bigint;
  telegramUsername?: string;
  firstName: string;
  lastName?: string;
  freshmanYear: number;
  guild: Guild;
};

export type User = UserWithoutTime & {
  createdAt: Date;
};

export type EntryProof = {
  fileIds: string[];
  caption: string | null;
  /** Telegram's id for the album the photos were sent in, if any */
  mediaGroupId: string | null;
};

export type CreateEntry = EntryProof & {
  distance: number;
  sport: Sport;
  userId: number;
  doublePoints: boolean;
};

export type EntryWithoutPoints = CreateEntry & {
  sportMultiplier: number;
};

export type EntryWithoutId = EntryWithoutPoints & {
  earnedPoints: number;
};

export type Entry = EntryWithoutId & {
  id: number;
  createdAt: Date;
  valid: boolean | null;
};

export type EntryWithUser = Entry & { user: User };

export type TeamStatistics = {
  totalPoints: number;
  totalKilometers: number;
  totalEntries: number;
  numberOfUniqueParticipants: number;
  proportionOfContinuingParticipants: number;
  pointsGainedInPeriod: number;
  proportionOfMilestoneAchievers: number;
};

export type Statistics = Map<Guild, TeamStatistics>;

export type pointsPerGuild = Map<Guild, number>;

export type PrivacyState = "accepted" | "rejected";

export type TimeSeriesData = [
  {
    date: Date;
    guild: Guild;
    totalPoints: number;
  },
];
export interface SessionData {
  state?: State;
}

export type MegaskabaContext =
  & SessionFlavor<SessionData>
  & ConversationFlavor<ChatTypeContext<Context, "private">>;

export type ConversationContext =
  & ChatTypeContext<Context, "private">
  & SessionFlavor<SessionData>;

export type MegaskabaConversation = Conversation<
  MegaskabaContext,
  ConversationContext
>;

export type PrivateCommandMegaskabaContext = ChatTypeContext<
  CommandContext<MegaskabaContext>,
  "private"
>;

export type PrivateCallbackMegaskabaContext = ChatTypeContext<
  CallbackQueryContext<MegaskabaContext>,
  "private"
>;
