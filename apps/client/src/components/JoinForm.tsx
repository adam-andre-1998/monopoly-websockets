import { useState, type FormEvent } from 'react';
import './style/JoinForm.css';

import { playerNames } from '@monopoly/shared';
import { openLeaderboard } from '../rankNavigation';

interface JoinFormProps {
  onJoin: (name: string, roomId: string) => void;
  joining: boolean;
  error: string;
}

export default function JoinForm({ onJoin, joining, error }: JoinFormProps) {
  const [name, setName] = useState('');
  const [roomId, setRoomId] = useState('');

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName || joining) return;
    const room = roomId.trim().toUpperCase() || 'LOBBY';
    onJoin(trimmedName, room);
  };

  return (
    <section className="join">
      <form className="join__card" onSubmit={handleSubmit}>
        <h1 className="join__title">Monopoly</h1>
        <p className="join__subtitle">Join a room to play. Share the room code with friends to play together.</p>

        <label className="join__label" htmlFor="join-name">Your name</label>
        <div className="join__name">
          <input
            id="join-name"
            className="join__input"
            type="text"
            value={name}
            maxLength={20}
            placeholder="Type or choose a name"
            onChange={e => setName(e.target.value)}
            autoFocus
          />
          <select
            aria-label="Choose a preset name"
            value={playerNames.includes(name) ? name : ''}
            onChange={e => setName(e.target.value)}
          >
            <option value="" disabled>Choose a name</option>
            {playerNames.map(player => <option key={player}>{player}</option>)}
          </select>
        </div>

        <label className="join__label" htmlFor="join-room">Room code</label>
        <input
          id="join-room"
          className="join__input"
          type="text"
          value={roomId}
          maxLength={20}
          placeholder="e.g. GAME-1234 (blank joins LOBBY)"
          onChange={e => setRoomId(e.target.value)}
        />

        {error && <p role="alert">{error}</p>}
        <button className="join__button" type="submit" disabled={!name.trim() || joining}>
          {joining ? 'Connecting…' : 'Join game'}
        </button>
        <button type="button" className="rank-link" disabled={joining} onClick={openLeaderboard}>Leaderboard</button>
      </form>
    </section>
  );
}
