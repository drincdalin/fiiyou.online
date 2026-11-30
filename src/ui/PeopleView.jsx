import { useCallback, useEffect, useState } from 'react';
import { friends } from '../index.js';
import { useImages, Avatar } from './shared.jsx';
import { ask } from './dialog.jsx';
import { friendlyError } from './errors.jsx';
import SearchView from './SearchView.jsx';
import { RowsSkeleton, EmptyState } from './states.jsx';
import { UsersThree, UserPlus } from '@phosphor-icons/react';
import { ProfileLink } from './router.jsx';

/** People: your Friends and the Requests waiting for you. Finding new people lives in Search (discover + search are one thing). */
export function PeopleView({ me, go, notify, onInvite }) {
  const [tab, setTab] = useState('discover');
  const [fl, setFl] = useState(null); const [inc, setInc] = useState([]);
  const loadF = useCallback(() => Promise.all([friends.listFriends().then(setFl), friends.incomingRequests().then(setInc)]).catch(() => setFl((x) => x || [])), []);
  useEffect(() => { loadF(); }, [loadF]);

  const img = useImages([...(fl || []), ...inc.map((r) => r.from)].map((p) => p?.avatar_path));
  const act = (fn, msg) => fn().then(() => { notify(msg); loadF(); }).catch((e) => notify(friendlyError(e), 'err'));
  const row = (p, extra) => (<div className="row" key={p.id}><ProfileLink username={p.username} className="who" aria-label="Open profile"><Avatar src={img[p.avatar_path]} size={44} /></ProfileLink><ProfileLink username={p.username} className="link">{p.display_name}<small>@{p.username}</small></ProfileLink>{extra}</div>);

  return (<div className="plain view"><div className="tabs">
    {[['discover', 'Discover'], ['friends', 'Friends'], ['requests', 'Requests']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l} {k === 'friends' && fl && <span className="count">{fl.length}</span>}{k === 'requests' && inc.length > 0 && <span className="count hot">{inc.length}</span>}</button>)}
    {onInvite && <button className="ghost sm" onClick={onInvite} style={{ marginLeft: 'auto' }}>Invite friends</button>}</div>
    {tab === 'discover' && <SearchView embedded me={me} go={go} notify={notify} onInvite={onInvite} />}
    {tab === 'friends' && (fl === null ? <RowsSkeleton label="Loading friends" /> : fl.length ? fl.map((f) => row(f, <span className="acts"><button className="primary sm" onClick={() => go('messages', null, f.id)}>Message</button><button className="ghost sm" onClick={async () => (await ask({ title: 'Remove this friend?', message: `${f.display_name} will be removed from your friends.`, confirmLabel: 'Remove', danger: true })) && act(() => friends.removeFriend(f.id), 'Removed')}>Remove</button></span>))
      : <EmptyState icon={UsersThree} title="No friends yet" action={<button type="button" className="primary" onClick={() => setTab('discover')}>Find people</button>}>Add a few people and their posts will show up on your home page.</EmptyState>)}
    {tab === 'requests' && (inc.length ? inc.map((r) => row(r.from, <span className="acts"><button className="primary sm" onClick={() => act(() => friends.acceptRequest(r.id), 'Friend added')}>Accept</button><button className="ghost sm" onClick={() => act(() => friends.declineRequest(r.id), 'Declined')}>Decline</button></span>)) : <EmptyState icon={UserPlus} title="No pending requests">When someone asks to be your friend, it shows up here.</EmptyState>)}
  </div>);
}
