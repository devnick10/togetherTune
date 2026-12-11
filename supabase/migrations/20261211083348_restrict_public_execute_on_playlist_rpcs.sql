-- Postgres grants EXECUTE on new functions to PUBLIC by default. These
-- playlist RPCs were created after the security hardening baseline, so they
-- kept that implicit grant even though the playlist migration grants EXECUTE
-- explicitly to authenticated. Remove the implicit PUBLIC/anon access while
-- preserving the direct authenticated grants.
revoke execute on function public.get_room_playlists(uuid) from public, anon;
revoke execute on function public.create_playlist(uuid, bigint, text) from public, anon;
revoke execute on function public.rename_playlist(uuid, bigint, uuid, text) from public, anon;
revoke execute on function public.delete_playlist(uuid, bigint, uuid) from public, anon;
revoke execute on function public.add_playlist_track(uuid, bigint, uuid, text, text) from public, anon;
revoke execute on function public.remove_playlist_track(uuid, bigint, uuid, uuid) from public, anon;
revoke execute on function public.reorder_playlist_tracks(uuid, bigint, uuid, uuid[]) from public, anon;
