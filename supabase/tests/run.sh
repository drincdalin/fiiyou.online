#!/usr/bin/env bash
# Rebuilds a throwaway local DB with mocked Supabase auth/storage, applies the
# migrations, then runs tests/10_tests.sql. Usage: sudo -u postgres ./run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB=vtest
# roles are cluster-wide: create them first so a fresh Postgres works too
psql -q -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if; if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if; if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if; end \$\$"
psql -q -c "drop database if exists $DB" -c "create database $DB"
psql -q -d $DB -c "grant usage on schema public to anon, authenticated" -c "alter default privileges in schema public grant all on tables to authenticated"
for f in tests/00_mock_supabase.sql migrations/0001_schema.sql migrations/0002_functions.sql \
         migrations/0003_policies.sql migrations/0004_storage.sql migrations/0005_theme_v2.sql migrations/0006_stickers_theme_v3.sql migrations/0007_profile_music.sql migrations/0008_repair_old_themes.sql migrations/0009_music_audio.sql migrations/0010_custom_fonts.sql migrations/0011_social_layer.sql migrations/0012_real_places.sql migrations/0013_custom_style.sql migrations/0014_export_everything.sql migrations/0015_admin.sql migrations/0016_get_post.sql migrations/0017_likers_and_views.sql migrations/0018_ubuntu_font.sql migrations/0019_chat_replies.sql migrations/0020_notifications.sql migrations/0021_push.sql seed.sql; do
  psql -v ON_ERROR_STOP=1 -q -d $DB -f "$f"
done
psql -q -d $DB -c 'grant select on public.localities to anon'
psql -v ON_ERROR_STOP=1 -d $DB -f tests/10_tests.sql
# 0022 (spam guard) rate-limits the bulk inserts in 10_tests.sql, so it is applied after them, then tested on its own
for f in migrations/0022_spam_and_bans.sql migrations/0023_media_read_scope.sql migrations/0024_onboarding_and_search.sql \
         migrations/0025_wall_notifications.sql migrations/0026_hashtags.sql migrations/0027_message_edit_delete.sql migrations/0028_comment_likes_replies_mentions.sql migrations/0029_search_schedule_pins_images.sql \
         migrations/0030_blocked_list.sql migrations/0031_official_github.sql migrations/0032_hardening.sql migrations/0033_rls_lockdown.sql migrations/0034_message_likes.sql migrations/0035_moderation.sql migrations/0036_moderation_emails.sql migrations/0037_localities_commune_county.sql migrations/0038_egress_diet.sql migrations/0039_remove_audio_uploads.sql migrations/0040_outbox_admin.sql migrations/0041_my_posts.sql migrations/0042_can_see_post_friends.sql migrations/0043_profile_after_email_confirmation.sql migrations/0044_realtime_friendships.sql migrations/0045_theme_custom_fonts.sql migrations/0046_show_on_map_default.sql migrations/0047_invites.sql migrations/0048_porch.sql migrations/0049_guestbook.sql migrations/0050_badges_profile_likes.sql migrations/0051_badges_set.sql migrations/0052_badges_og.sql migrations/0053_require_avatar.sql migrations/0054_phone_profile.sql migrations/0055_phone_pin_same_profile.sql migrations/0056_revoke_public_phone_functions.sql migrations/0057_delete_user_reason.sql migrations/0058_photo_limit_15.sql migrations/0059_photo_limit_exempt.sql migrations/0060_polls.sql migrations/0061_account_restrictions.sql migrations/0062_feed_prefs.sql migrations/0063_phone_sticker_x.sql migrations/0064_free_stickers.sql migrations/0065_say_font.sql migrations/0066_phone_layout_preset.sql migrations/0067_remove_media_file_cap.sql; do
  psql -v ON_ERROR_STOP=1 -q -d $DB -f "$f"
done
psql -v ON_ERROR_STOP=1 -d $DB -f tests/20_media_scope.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/30_onboarding_search.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/40_search_schedule_pins.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/50_hardening.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/60_message_likes.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/70_moderation.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/80_audio_removed.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/90_outbox_admin.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/95_my_posts.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/96_confirm_profile.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/97_require_avatar.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/98_phone_profile.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/99_phone_pin_profile.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/100_photo_limit.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/101_photo_exempt.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/102_polls.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/103_restrictions.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/104_phone_sticker_x.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/105_free_stickers.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/106_say_font.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/107_phone_layout_preset.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/108_no_media_file_cap.sql
