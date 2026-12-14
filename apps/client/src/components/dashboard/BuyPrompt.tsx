import { useContext } from 'react';
import { tileState } from '@monopoly/shared';
import stateContext from '../../internal';
import GameDialog from '../GameDialog';
import { formatMoney } from './format';
import propertyColors from '../propertyColors';

export default function BuyPrompt() {
  const { state, socketFunctions, playerId } = useContext(stateContext);
  const player = typeof playerId === 'string' ? state.players[playerId] : undefined;
  if (!player) return null;
  const tile = tileState[player.currentTile];
  const price = tile.price ?? 0;
  const canAfford = player.accountBalance >= price;

  return (
    <GameDialog titleId="buy-deed-title" className="modal__card--offers">
      <header className="game-dialog__heading">
        <p className="game-eyebrow">Unowned property</p>
        <h2 id="buy-deed-title" className="debt-panel__property"><span className="debt-panel__property-color" style={{ backgroundColor: propertyColors[tile.color ?? ''] ?? '#777' }} aria-hidden="true" />{tile.streetName}</h2>
      </header>
      <div className="game-dialog__metrics">
        <div><span>Price</span><strong>{formatMoney(price)}</strong></div>
        <div><span>Your cash</span><strong>{formatMoney(player.accountBalance)}</strong></div>
      </div>
      {!canAfford && <p className="game-dialog__hint">You can send this property to auction.</p>}
      <div className="game-dialog__buttons">
        <button className="game-button game-button--quiet" type="button" onClick={socketFunctions.declineProperty}>Send to auction</button>
        <button className="game-button game-button--primary" type="button" disabled={!canAfford}
          onClick={socketFunctions.buyProperty}>Buy for {formatMoney(price)}</button>
      </div>
    </GameDialog>
  );
}
