-- 0067: remove the "80 files per account" cap on the media bucket. Run after 0066.
--
-- Why: 0004 added a count check to media_insert_own: an account could never hold more than 80 objects in the
-- 'media' bucket in total. Every picture counts toward it: avatar, cover, background, every sticker, every gallery
-- photo and every post image. A profile with a lot of stickers therefore hit 80 and could no longer upload a photo
-- or post a picture, even with fewer than 15 gallery photos. It was a free-tier safety net; it is not needed on the
-- self-hosted setup.
--
-- What stays exactly as it was (all enforced elsewhere, none of it touched here):
--   * the folder rule: a person can only write inside their own <user_id>/ folder (still in this policy)
--   * the bucket limits from 0004: 1.5 MB per file, only webp / jpeg / png / gif
--   * the client compression budgets (src/api/media.js PRESETS, GIF caps)
--   * the 15 gallery photos per profile (0058 / 0059, trigger limit_photos on public.photos)
--   * update / delete policies, moderator delete (0035), read scope (0023)
--
-- Nothing is deleted or changed for existing accounts. Rollback: re-create the policy with the count check from 0004.

drop policy if exists media_insert_own on storage.objects;
create policy media_insert_own on storage.objects for insert to authenticated
  with check (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
