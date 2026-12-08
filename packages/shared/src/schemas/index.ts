import { z } from "zod";

import {
  DISPLAY_NAME_MAX_LENGTH,
  PLAYLIST_NAME_MAX_LENGTH,
  ROOM_NAME_MAX_LENGTH,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
} from "../constants";

export const usernameSchema = z
  .string()
  .trim()
  .min(USERNAME_MIN_LENGTH, {
    message: `Username must be at least ${USERNAME_MIN_LENGTH} characters.`,
  })
  .max(USERNAME_MAX_LENGTH, {
    message: `Username must be at most ${USERNAME_MAX_LENGTH} characters.`,
  })
  .regex(/^[a-z0-9_]+$/, {
    message: "Username can only contain lowercase letters, numbers, and underscores.",
  })
  .transform((value) => value.toLowerCase());

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, { message: "Display name is required." })
  .max(DISPLAY_NAME_MAX_LENGTH, {
    message: `Display name must be at most ${DISPLAY_NAME_MAX_LENGTH} characters.`,
  });

export const roomNameSchema = z
  .string()
  .trim()
  .min(1, { message: "Room name is required." })
  .max(ROOM_NAME_MAX_LENGTH, {
    message: `Room name must be at most ${ROOM_NAME_MAX_LENGTH} characters.`,
  });

export const playlistNameSchema = z
  .string()
  .trim()
  .min(1, { message: "Playlist name is required." })
  .max(PLAYLIST_NAME_MAX_LENGTH, {
    message: `Playlist name must be at most ${PLAYLIST_NAME_MAX_LENGTH} characters.`,
  });

export const inviteCodeSchema = z
  .string()
  .trim()
  .min(8, { message: "Invite code must be at least 8 characters." })
  .max(36, { message: "Invite code must be at most 36 characters." })
  .regex(/^[a-f0-9]+$/i, {
    message: "Invite code can only contain letters and numbers.",
  })
  .transform((value) => value.toLowerCase());

export type Username = z.infer<typeof usernameSchema>;
export type DisplayName = z.infer<typeof displayNameSchema>;
export type RoomName = z.infer<typeof roomNameSchema>;
export type PlaylistName = z.infer<typeof playlistNameSchema>;
export type InviteCode = z.infer<typeof inviteCodeSchema>;
