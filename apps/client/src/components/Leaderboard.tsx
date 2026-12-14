import { useContext, useEffect, useState } from 'react';
import type { Profile, Rankings, Standing } from '@monopoly/shared';
import stateContext from '../internal';
import { backFromRanks, openProfile } from '../rankNavigation';
import { formatMoney as money } from './dashboard/format';
import './style/Leaderboard.css';

const columns = {
  wins: 'Wins', games: 'Games', winRate: 'Win %', averageFinish: 'Avg. place',
  streak: 'Win streak', bestStreak: 'Best streak',
} as const;
const metrics = Object.keys(columns) as Metric[];
type Metric = keyof typeof columns;
const rate = (p: Standing) => p.games ? p.winRate.toFixed(1) + '%' : '—';
const finish = (p: Standing) => p.games ? p.averageFinish.toFixed(2) : '—';

function PlayerStats({ player }: { player: Profile }) {
  if (!player.games) return <p>No completed games yet.</p>;
  const t = player.totals;
  const sections = {
    Results: { Games: player.games, Wins: player.wins, Losses: player.games - player.wins,
      'Win rate': rate(player), 'Average place': finish(player), 'Win streak': player.streak,
      'Best streak': player.bestStreak, Eliminations: t.eliminations, 'Lost to board': t.boardLosses,
      'Most eliminations by': player.nemesis ?? '—' },
    Money: { 'Peak cash': money(t.peakCash), 'Rent collected': money(t.rentReceived),
      'Rent paid': money(t.rentPaid), 'Largest rent collected': money(t.biggestRent),
      'Free Parking wins': t.jackpots, 'Free Parking payout': money(t.parkingCash),
      'Largest jackpot': money(t.biggestJackpot) },
    Properties: { 'Deeds bought': t.deeds, 'Sets completed': t.sets, 'Houses built': t.houses,
      'Hotels built': t.hotels, Mortgages: t.mortgages },
    Auctions: { Wins: t.auctions, Spent: money(t.auctionSpend), 'Highest winning bid': money(t.biggestBid),
      'Best discount': money(t.bestDiscount) },
    Trades: { Completed: t.trades, 'Offers sent': t.proposals, 'Offers accepted': t.accepted, 'Offers declined': t.declined },
    Dice: { Rolls: t.rolls, 'Average roll': t.rolls ? player.averageRoll.toFixed(2) : '—',
      Doubles: t.doubles, 'Triple doubles': t.tripleDoubles, 'Slow rolls': t.slowRolls },
    Jail: { Visits: t.jail, 'Escaped with doubles': t.escapes, 'Bail paid': money(t.bail), 'Jail cards used': t.jailCards },
    Board: { 'Rolled onto GO': t.landedGo, Chance: t.chance, 'Community Chest': t.chest },
  };
  return <div className="ranks__details">
    {Object.entries(sections).map(([title, values]) => <section key={title}>
      <h2>{title}</h2>
      <dl>{Object.entries(values).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </section>)}
  </div>;
}

function Standings({ players }: { players: Standing[] }) {
  const [metric, setMetric] = useState<Metric>('wins');
  const [reverse, setReverse] = useState(false);
  const ascending = (metric === 'averageFinish') !== reverse;
  const sorted = [...players].sort((a, b) =>
    Number(!!b.games) - Number(!!a.games) ||
    (ascending ? a[metric] - b[metric] : b[metric] - a[metric]));
  const sort = (key: Metric) => {
    setReverse(key === metric && !reverse);
    setMetric(key);
  };
  return (
    <section className="ranks__sheet" aria-label="All-time standings">
      <div className="ranks__guide">
        <p>{players.some(p => p.games) ? 'Select a player for lifetime stats.' : 'Rankings appear after the first completed game.'}</p>
        <span>Swipe for more stats →</span>
      </div>
      <div className="ranks__scroll" role="region" aria-label="Player rankings" tabIndex={0}>
        <table>
          <thead><tr>
            <th scope="col"><span className="ranks__place">#</span>Player</th>
            {metrics.map(key => <th scope="col" key={key}
              aria-sort={metric === key ? (ascending ? 'ascending' : 'descending') : undefined}>
              <button type="button" onClick={() => sort(key)}>{columns[key]}
                <span aria-hidden="true">{metric !== key ? '↕' : ascending ? '↑' : '↓'}</span>
              </button>
            </th>)}
          </tr></thead>
          <tbody>{sorted.map((player, index) => (
            <tr key={player.name} onClick={() => openProfile(player.name)}>
              <th scope="row">
                <button type="button" aria-label={'View stats for ' + player.name}>
                  <span className="ranks__place">{player.games ? index + 1 : '–'}</span>
                  <span>{player.name}</span>
                </button>
              </th>
              {metrics.map(key => <td key={key} className={key === metric ? 'ranks__sorted' : undefined}>
                {key === 'winRate' ? rate(player) : key === 'averageFinish' ? finish(player) : player[key]}
              </td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

function RankContent({ name }: { name: string }) {
  const { socket } = useContext(stateContext);
  const [data, setData] = useState<Profile | Rankings | null>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    const receive = (error: Error | null, result: Profile | Rankings | null) => {
      if (active) setData(error ? null : result);
    };
    if (name) socket.timeout(15000).emit('profile', name, receive);
    else socket.timeout(15000).emit('leaderboard', receive);
    return () => { active = false; };
  }, [socket, name, attempt]);

  if (data === undefined) return <p className="ranks__notice" role="status">Loading…</p>;
  if (!data) return <p className="ranks__notice" role="alert">Couldn’t load stats.{' '}
    <button className="rank-link" type="button" onClick={() => { setData(undefined); retry(n => n + 1); }}>Try again</button>
  </p>;
  if ('totals' in data) return <PlayerStats player={data} />;
  if (!data.persistent) return <p className="ranks__notice">Leaderboard unavailable. Connect a database to save results.</p>;
  return <Standings players={data.players} />;
}

function focusTitle(heading: HTMLHeadingElement | null) {
  if (!heading) return;
  heading.closest('main')?.scrollTo(0, 0);
  heading.focus({ preventScroll: true });
}

export default function Leaderboard({ name, returnLabel }: { name: string; returnLabel: string }) {
  return (
    <main className="ranks">
      <div className="ranks__content">
        <header>
          <button type="button" className="ranks__back" onClick={() => backFromRanks(!!name)}>
            ← {name ? 'Leaderboard' : returnLabel}
          </button>
          <small>{name ? 'Lifetime stats' : 'All rooms · All time'}</small>
          <h1 key={name} tabIndex={-1} ref={focusTitle}>{name || 'Leaderboard'}</h1>
        </header>
        <div hidden={!!name}><RankContent name="" /></div>
        {name && <RankContent key={name} name={name} />}
      </div>
    </main>
  );
}
