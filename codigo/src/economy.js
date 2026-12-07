// Compras: regras comuns à loja do jogador e à compra automática dos bots.
import { WEAPONS, GEAR } from './config.js';
import { gunState } from './actor.js';

export function itemPrice(actor, id) {
  if (id === 'helmet' && actor.armor >= 100 && !actor.helmet) return 350;
  return (WEAPONS[id] || GEAR[id]).price;
}

export function ownedState(actor, id) {
  if (WEAPONS[id]) {
    const slot = WEAPONS[id].slot;
    return actor.inv[slot] && actor.inv[slot].id === id ? 'owned' : null;
  }
  if (id === 'vest') return actor.armor >= 100 ? 'owned' : null;
  if (id === 'helmet') return actor.armor >= 100 && actor.helmet ? 'owned' : null;
  if (id === 'kit') return actor.inv.kit ? 'owned' : null;
  return actor.inv[id] >= GEAR[id].max ? 'owned' : null;
}

export function purchase(actor, id, free = false) {
  if (ownedState(actor, id)) return false;
  const price = free ? 0 : itemPrice(actor, id);
  if (actor.money < price) return false;
  actor.money -= price;
  if (WEAPONS[id]) {
    const def = WEAPONS[id];
    actor.inv[def.slot] = gunState(id);
    actor.slot = def.slot === 'primary' || !actor.inv.primary ? def.slot : actor.slot;
    actor.drawT = 0.4; actor.reloadT = 0;
  } else if (id === 'vest') actor.armor = 100;
  else if (id === 'helmet') { actor.armor = 100; actor.helmet = true; }
  else if (id === 'kit') actor.inv.kit = true;
  else actor.inv[id]++;
  return true;
}

export function botBuy(a) {
  const r = Math.random();
  if (!a.inv.primary) {
    if (a.money >= 5750 && r < 0.14) purchase(a, 'artico');
    else if (a.money >= 5200 && r < 0.24) purchase(a, 'bastiao');
    else if (a.money >= 3700) purchase(a, r < 0.5 ? 'lince' : 'carcara');
    else if (a.money >= 2400) purchase(a, r < 0.65 ? 'vespa' : 'marreta');
    else if (a.money >= 1300 && r < 0.4) purchase(a, 'trovao');
  }
  if (a.money >= 1000) purchase(a, 'helmet'); else if (a.money >= 650) purchase(a, 'vest');
  if (a.money >= 600 && Math.random() < 0.55) purchase(a, 'frag');
  if (a.money >= 600 && Math.random() < 0.25) purchase(a, 'smoke');
  a.slot = a.bestSlot();
}

// "Compra rápida" do jogador: sempre o conjunto mais seguro que o dinheiro permite.
export function quickBuy(a) {
  if (!a.inv.primary) {
    const best = ['lince', 'carcara', 'vespa', 'marreta', 'trovao'].find((id) => a.money >= WEAPONS[id].price);
    if (best) purchase(a, best);
  }
  if (!purchase(a, 'helmet')) purchase(a, 'vest');
  for (const id of ['medkit', 'frag', 'smoke', 'medkit', 'flash', 'frag']) purchase(a, id);
  a.slot = a.bestSlot();
}

export function resetLoadout(a) {
  a.inv.primary = null; a.inv.secondary = gunState('p9'); a.inv.knife = gunState('faca');
  a.inv.frag = a.inv.flash = a.inv.smoke = a.inv.medkit = 0; a.inv.kit = false;
  a.armor = 0; a.helmet = false; a.slot = 'secondary';
}
