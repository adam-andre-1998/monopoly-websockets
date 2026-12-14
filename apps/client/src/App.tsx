import { useEffect, useReducer, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import type { GameState } from '@monopoly/shared';
import Leaderboard from './components/Leaderboard';
import { useRankPage } from './rankNavigation';
import Board from './components/Board';
import JoinForm from './components/JoinForm';
import GameDialog from './components/GameDialog';
import stateContext from './internal';
import type { AppSocket, SocketFunctions } from './types';
import './App.css';

// __SOCKET_URL__ is injected by Vite's `define` (see vite.config.ts) at build
// time. The `typeof` guard keeps this safe in dev too, where it resolves to
// same-origin (empty) and the Vite proxy forwards socket.io traffic.
const socketUrl = typeof __SOCKET_URL__ !== 'undefined' ? __SOCKET_URL__ : '';
const socket: AppSocket = io(socketUrl || undefined);

const socketFunctions: SocketFunctions = {
  newPlayer: (name, roomId) => socket.emit('new player', name, roomId),
  rollDice: () => socket.emit('roll dice'),
  slowRoll: (step) => socket.emit('slow roll', step),
  buyProperty: () => socket.emit('buy property', true),
  sendChat: (message) => socket.emit('send chat', message),
  createTradeOffer: (offer) => socket.emit('create trade offer', offer),
  acceptTradeOffer: (offerId) => socket.emit('accept trade offer', offerId),
  declineTradeOffer: (offerId) => socket.emit('decline trade offer', offerId),
  startGame: () => socket.emit('start game', ''),
  rollForOrder: (round) => socket.emit('roll for order', round),
  buildHouse: (tileID) => socket.emit('build house', tileID),
  sellHouse: (tileID) => socket.emit('sell house', tileID),
  mortgageProperty: (tileID) => socket.emit('mortgage property', tileID),
  unmortgageProperty: (tileID) => socket.emit('unmortgage property', tileID),
  payBail: () => socket.emit('pay bail'),
  useJailCard: () => socket.emit('use jail card'),
  declineProperty: () => socket.emit('decline property'),
  placeBid: (amount, buildingTile) => socket.emit('place bid', amount, buildingTile),
  passBid: () => socket.emit('pass bid'),
};

const initialState: GameState = {
  boardState: {
    gameStarted: false,
    players: [],
    finishedPlayers: {},
    currentPlayer: { id: '', hasMoved: false, doublesCount: 0 },
    logs: [],
    diceValue: { dice1: 0, dice2: 0 },
    ownedProps: {},
    freeParkingPot: 0,
    housesAvailable: 32,
    hotelsAvailable: 12,
    chanceCardsRemaining: 16,
    communityChestCardsRemaining: 16,
    drawnCards: [],
    nextCardId: 1,
    winner: null,
    auction: null,
  },
  players: {},
  turnInfo: {},
  loaded: false,
};

type Action = { type: 'updateGameState'; payload: GameState; logOffset: number } | { type: 'step'; tile: number };

const reducer = (state: GameState, action: Action): GameState => {
  switch (action.type) {
    case 'updateGameState': {
      const { payload, logOffset } = action;
      // Joining or reconnecting loads a snapshot. Keep unfinished opening
      // rolls playable, but only show results for a roll we saw finish live.
      if (!logOffset) return { ...payload, boardState: { ...payload.boardState, openingRollResult: undefined } };
      const openingRollResult = !payload.boardState.gameStarted ? undefined : state.boardState.openingRoll
        ? payload.boardState.openingRollResult
        : state.boardState.openingRollResult;
      const previous = state.boardState.logs;
      const incoming = payload.boardState.logs;
      const prefix = previous.length === logOffset ? previous : previous.slice(0, logOffset);
      const logs = incoming.length ? prefix.concat(incoming) : prefix;
      return { ...payload, boardState: { ...payload.boardState, logs, openingRollResult } };
    }
    case 'step': {
      const board = state.boardState;
      if (!board.motion) return state;
      return { ...state, boardState: { ...board, motion: { ...board.motion, tile: action.tile } } };
    }
    default:
      return state;
  }
};

export default function App() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [playerId, setPlayerId] = useState<string | false>(false);
  const [seatReady, setSeatReady] = useState(false);
  const [joining, setJoining] = useState(false);
  const [saveWarning, setSaveWarning] = useState(false);
  const [joinError, setJoinError] = useState('');
  const joinRequest = useRef<{ name: string; roomId: string } | null>(null);

  const handleJoin = (name: string, roomId: string) => {
    joinRequest.current = { name, roomId };
    setJoinError('');
    setJoining(true);
    if (socket.connected) socketFunctions.newPlayer(name, roomId);
  };

  useEffect(() => {
    const onConnect = () => {
      const request = joinRequest.current;
      if (request) socketFunctions.newPlayer(request.name, request.roomId);
    };
    const onDisconnect = () => setSeatReady(false);
    const onSeatJoined = (id: string) => {
      setPlayerId(id);
      setSeatReady(true);
      setJoining(false);
    };
    const onJoinRejected = (message: string) => {
      joinRequest.current = null;
      setPlayerId(false);
      setSeatReady(false);
      setJoining(false);
      setJoinError(message);
    };
    const onUpdate = (payload: GameState, logOffset: number) =>
      dispatch({ type: 'updateGameState', payload, logOffset });
    const onStep = (tile: number) => dispatch({ type: 'step', tile });

    socket.on('connect', onConnect);
    socket.on('save warning', setSaveWarning);
    socket.on('disconnect', onDisconnect);
    socket.on('seat joined', onSeatJoined);
    socket.on('join rejected', onJoinRejected);
    socket.on('update', onUpdate);
    socket.on('token step', onStep);

    return () => {
      socket.off('connect', onConnect);
      socket.off('save warning', setSaveWarning);
      socket.off('disconnect', onDisconnect);
      socket.off('seat joined', onSeatJoined);
      socket.off('join rejected', onJoinRejected);
      socket.off('update', onUpdate);
      socket.off('token step', onStep);
    };
  }, []);

  const disconnectedPlayers = state.boardState.winner ? [] : Object.values(state.players)
    .filter(player => player.disconnected).map(player => player.name);
  const rankPage = useRankPage();
  const board = state.boardState;
  // Keep timed auctions and opening rolls accessible while browsing statistics.
  const browsing = rankPage !== null && (!playerId || !(board.auction || board.openingRoll));
  const returnLabel = !playerId ? 'Join game' : board.winner ? 'Final standings' : board.gameStarted ? 'Game' : 'Lobby';
  const paused = !seatReady || disconnectedPlayers.length > 0;

  return (
    <stateContext.Provider value={{
      state, socketFunctions, playerId, socket,
    }}
    >
      {browsing && <Leaderboard name={rankPage} returnLabel={returnLabel} />}
      <main className="App" hidden={browsing}>
        {playerId ? (
          <>
            <div className="game-root" inert={paused}><Board roomCode={joinRequest.current?.roomId} paused={paused || browsing} /></div>
            {saveWarning && <p role="alert" className="save-warning">Game progress hasn’t been saved. Retrying…</p>}
            {paused && !browsing && (
              <GameDialog titleId="room-pause-title" className="modal__card--offers" overlayClassName="pause-overlay">
                  <h2 id="room-pause-title">{!seatReady ? 'Reconnecting to your room' : 'Game paused'}</h2>
                  {seatReady && <p>Waiting for {disconnectedPlayers.join(', ')} to rejoin.</p>}
                  <p>Use the same name and room code to return to your seat.</p>
              </GameDialog>
            )}
          </>
        ) : <JoinForm onJoin={handleJoin} joining={joining} error={joinError} />}
      </main>
    </stateContext.Provider>
  );
}
