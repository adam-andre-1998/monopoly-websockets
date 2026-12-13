import {
  useContext, useEffect, useRef, useState,
} from 'react';
import { useReducedMotion } from 'framer-motion';
import { hasPendingBoardDecision } from '@monopoly/shared';
import './style/Dice.css';
import stateContext from '../internal';
import displayPositionsContext from '../displayPositionsContext';

// Cube rotation (degrees) needed to bring a given face value to the front.
const faceRotation: Record<number, { x: number; y: number }> = {
  1: { x: 0, y: 0 },
  2: { x: 0, y: -90 },
  3: { x: -90, y: 0 },
  4: { x: 90, y: 0 },
  5: { x: 0, y: 90 },
  6: { x: 0, y: 180 },
};

// Pip layout per face, as [row, column] cells in a 3x3 grid.
const pipPositions: Record<number, [number, number][]> = {
  0: [],
  1: [[2, 2]],
  2: [[1, 1], [3, 3]],
  3: [[1, 1], [2, 2], [3, 3]],
  4: [[1, 1], [1, 3], [3, 1], [3, 3]],
  5: [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3]],
  6: [[1, 1], [1, 3], [2, 1], [2, 3], [3, 1], [3, 3]],
};

const faceValues = [1, 2, 3, 4, 5, 6];

interface DieCubeProps {
  value: number;
  spins: number;
  reduced: boolean;
  hidden?: boolean;
}

function DieCube({ value, spins, reduced, hidden }: DieCubeProps) {
  const base = faceRotation[value] ?? faceRotation[1];
  // Extra full turns give the tumble; reduced motion snaps straight to the face.
  const extra = reduced ? 0 : spins * 360;
  const cubeStyle = {
    transform: `rotateX(${base.x + extra}deg) rotateY(${base.y + extra}deg)`,
    transition: reduced ? 'none' : undefined,
  };
  return (
    <div className={hidden ? 'die die--hidden' : 'die'}>
      <div className="die__cube" style={cubeStyle}>
        {faceValues.map(face => (
          <div key={face} className={`die__face die__face--${face}`}>
            {pipPositions[face].map(([row, column]) => (
              <span
                key={`${row}-${column}`}
                className="die__pip"
                style={{ gridRow: row, gridColumn: column }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Dice({ isMyTurn }: { isMyTurn: boolean }) {
  const { state, socketFunctions, playerId } = useContext(stateContext);
  const displayPositions = useContext(displayPositionsContext);
  const reduced = useReducedMotion() ?? false;

  // Hold off rolling until every token has finished its stepped walk, so the next
  // player can't start moving while the previous token is still travelling.
  const tokensSettled = Object.keys(state.players).every(
    id => (displayPositions[id] ?? state.players[id].currentTile) === state.players[id].currentTile,
  );

  // The server owns the dice now: rolling, movement and tile resolution all
  // happen server-side, so the client only asks to roll on its turn.
  const me = typeof playerId === 'string' ? state.players[playerId] : undefined;
  const utilityRentPending = state.turnInfo.utilityRentPending === true;
  const board = state.boardState;
  const slow = board.slowRoll;
  const isSlow = !!slow;
  const canRoll = board.gameStarted && isMyTurn
    && !hasPendingBoardDecision(board) && !board.winner
    && (!board.currentPlayer.hasMoved || utilityRentPending)
    && tokensSettled;

  const dice = board.diceValue;
  const first = slow?.firstDie ?? dice.dice1;
  const second = dice.dice2;

  const [spins, setSpins] = useState({ first: 0, second: 1 });
  const previous = useRef<{ first: number; second: number; isSlow: boolean } | undefined>(undefined);
  useEffect(() => {
    const last = previous.current;
    const facesChanged = last?.first !== first || last?.second !== second;
    const spinFirst = first > 0 && (isSlow ? !last?.isSlow : !last?.isSlow && facesChanged);
    const spinSecond = second > 0 && !isSlow && (last?.isSlow || facesChanged);
    previous.current = { first, second, isSlow };
    if (spinFirst || spinSecond) {
      setSpins(count => ({
        first: count.first + Number(spinFirst),
        second: count.second + Number(spinSecond),
      }));
    }
  }, [first, second, isSlow]);

  return (
    <section className="dice">
      <div className="dice__actions">
        <button className="dice__button" type="button" disabled={!canRoll || isSlow} onClick={socketFunctions.rollDice}>
          {!isMyTurn ? 'Roll Dice' : !tokensSettled ? 'Moving…' : utilityRentPending
            ? 'Roll for rent' : me?.isJail ? 'Roll for doubles' : 'Roll Dice'}
        </button>
        <button className="dice__button dice__button--slow" type="button"
          disabled={!canRoll || (isSlow && slow.playerId !== playerId)}
          onClick={() => socketFunctions.slowRoll(isSlow ? 2 : 1)}>
          Slow Roll
        </button>
      </div>
      <div className="dice__cubes" aria-hidden="true">
        <DieCube value={first} spins={spins.first} reduced={reduced} />
        <DieCube value={second} spins={spins.second} reduced={reduced} hidden={isSlow} />
      </div>
      <h2 className="dice__result" aria-live="polite">
        {isSlow ? `First die: ${first}` : first + second > 0 ? `Last roll: ${first + second}` : 'No roll yet'}
        {!isSlow && !utilityRentPending && first > 0 && first === second && <span className="dice__extra">Doubles</span>}
      </h2>
    </section>
  );
}
