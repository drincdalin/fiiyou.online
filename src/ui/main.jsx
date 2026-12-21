import '../lib/authLink.js';   // FIRST: reads what an email link left in the address bar before supabase-js touches it
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { DialogHost, installDialogs } from './dialog.jsx';
import { MusicPlayerProvider } from './musicPlayer.jsx';
import MusicDock from './MusicDock.jsx';
import Xmas from './Xmas.jsx';
import { bootRouter } from './router.jsx';
import { Boundary, OfflineBanner } from './errors.jsx';
import { captureInvite } from '../lib/invite.js';
import { recordInviteVisit } from '../api/invites.js';
import { captureInstall } from './install.js';
import { watchKeyboard, fixAndroidInset } from './viewport.js';
import './tokens.css';      // every design token, declared once (loads first: the other sheets read them)
import './styles.css';
import './design.css';
import './ui-theme.css';
import './social-ui.css';   // hashtags, comment layout, chat message menu
import './gif.css';         // GIF picker, GIF bubbles and the textarea composer
import './avatarCrop.css';  // profile picture crop dialog
import './polish.css';      // release polish
import './musicPlayer.css'; // global music player: mini dock, Now Playing sheet, queue (loads last: only .mp-* plus a few .player.mpcard lines)
import './nav.css';         // navigation redesign: floating island on phones, roomy top bar on desktop (every rule is .nav-scoped, so it wins without touching the old nav rules)
import './map.css';         // map screen layout: search row + one-line chips on phones, controls that never overlap (loads after nav.css)
import './system.css';      // design system: type, spacing, motion and elevation tokens, shared states (loads last so it is the final word)
import './composer.css';    // the post composer (after system.css so it has the last word on the older composer rules)
import './poll.css';        // polls on questions (composer answers form + the poll under a post)
import './refine.css';      // final polish: input + button pairs, icon centring, press feedback, tabular numbers
import './fintech.css';     // final app-chrome polish: hairlines, radii, soft depth, control states (profiles excluded)
import './profileLinks.css';   // real links to profiles, posts and tags look like the buttons they replaced
import './feedFinish.css';     // final finish for Home: post cards, mentions, sidebar card
import './pullRefresh.css';   // pull-to-refresh on touch screens
import './feedTuner.css';   // Feed Tuner: the tuner, the line above the feed and the first-time launch card (loads after fintech.css so it has the last word)
import './phoneProfile.css';// phone profile per-device layout/theme (loads last so it has the final word)
import './homepage.css';    // one square button, tile and tab (docs/DESIGN_HOMEPAGE.md §4.1–4.3; loads last, profiles excluded)
import './motion.css';      // how the app moves (loads last; everything behind prefers-reduced-motion: no-preference)
import './postUi.css';      // post cards, the post menu, the photo viewer, report / share sheets and the open-post page (loads after motion.css so it has the final word)

bootRouter();       // old /#/... links become real paths
const inviter = captureInvite({ base: import.meta.env.BASE_URL.replace(/\/$/, '') });   // /invite/<username>: remember who invited you, then show the normal page
if (inviter) recordInviteVisit(inviter);   // one visit per browser/inviter/week; never blocks the page
fixAndroidInset();   // Android: don't count the system nav bar twice under the dock
watchKeyboard();     // phones: tab bar steps aside while the keyboard is open
captureInstall();   // keep the browser's "install app" offer for the Settings button (it only fires once, early)
installDialogs();   // any leftover window.alert() shows the in-app card too
createRoot(document.getElementById('root')).render(
  <Boundary>
    <MusicPlayerProvider>   {/* the sound lives up here, so a song keeps playing across every page */}
      <App />
      <MusicDock />
    </MusicPlayerProvider>
    <DialogHost /><OfflineBanner />
    <Xmas />
  </Boundary>,
);
