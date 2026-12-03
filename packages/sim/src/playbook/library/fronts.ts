import type { Front, FrontRole, FrontSide } from '../schema.js';

type S = [slot: string, role: FrontRole, technique: number, depth: number, side: FrontSide];
const slots = (...list: S[]): Front['slots'] => list.map(([slot, role, technique, depth, side]) => ({ slot, role, technique, depth, side }));
const CB: S[] = [['CB1', 'CB', 0, 0, 'left'], ['CB2', 'CB', 0, 0, 'right']];
const SAF: S[] = [['FS', 'S', 0, 0, 'weak'], ['SS', 'S', 0, 0, 'strong']];
const NB: S = ['NB', 'NB', 0, 0, 'strong'];

/** The twelve defensive fronts. Technique is standard DL numbering (0 head-up C … 9 outside TE); DBs align by rule unless given a depth. */
export const FRONTS: Front[] = [
  { id: '43-over', name: '4-3 Over', group: 'base', scheme: '4-3', slots: slots(
    ['LE', 'DL', 5, 1, 'weak'], ['DT2', 'DL', 1, 1, 'weak'], ['DT1', 'DL', 3, 1, 'strong'], ['RE', 'DL', 7, 1, 'strong'],
    ['WLB', 'LB', 3, 4.6, 'weak'], ['MLB', 'LB', 0, 4.8, 'middle'], ['SLB', 'LB', 9, 3.8, 'strong'], ...CB, ...SAF) },
  { id: '43-under', name: '4-3 Under', group: 'base', scheme: '4-3', slots: slots(
    ['LE', 'DL', 7, 1, 'weak'], ['DT2', 'DL', 3, 1, 'weak'], ['DT1', 'DL', 1, 1, 'strong'], ['RE', 'DL', 5, 1, 'strong'],
    ['SLB', 'LB', 9, 1, 'strong'], ['MLB', 'LB', 1, 4.8, 'strong'], ['WLB', 'LB', 3, 4.6, 'weak'], ...CB, ...SAF) },
  { id: '43-wide', name: '4-3 Wide', group: 'base', scheme: '4-3', slots: slots(
    ['LE', 'DL', 9, 1, 'weak'], ['DT2', 'DL', 1, 1, 'weak'], ['DT1', 'DL', 3, 1, 'strong'], ['RE', 'DL', 9, 1, 'strong'],
    ['WLB', 'LB', 3, 4.6, 'weak'], ['MLB', 'LB', 0, 4.8, 'middle'], ['SLB', 'LB', 6, 4.2, 'strong'], ...CB, ...SAF) },
  { id: '34-odd', name: '3-4 Odd', group: 'base', scheme: '3-4', slots: slots(
    ['LE', 'DL', 4, 1, 'weak'], ['NT', 'DL', 0, 1, 'middle'], ['RE', 'DL', 4, 1, 'strong'],
    ['LOLB', 'EDGE', 9, 1, 'weak'], ['ROLB', 'EDGE', 9, 1, 'strong'], ['LILB', 'LB', 2, 4.6, 'weak'], ['RILB', 'LB', 2, 4.6, 'strong'], ...CB, ...SAF) },
  { id: '34-tite', name: '3-4 Tite', group: 'base', scheme: '3-4', slots: slots(
    ['LE', 'DL', 3, 1, 'weak'], ['NT', 'DL', 0, 1, 'middle'], ['RE', 'DL', 3, 1, 'strong'],
    ['LOLB', 'EDGE', 9, 1, 'weak'], ['ROLB', 'EDGE', 9, 1, 'strong'], ['LILB', 'LB', 4, 4.8, 'weak'], ['RILB', 'LB', 4, 4.8, 'strong'], ...CB, ...SAF) },
  { id: 'nickel-425', name: 'Nickel 4-2-5', group: 'nickel', scheme: '4-3', slots: slots(
    ['LE', 'DL', 5, 1, 'weak'], ['DT2', 'DL', 1, 1, 'weak'], ['DT1', 'DL', 3, 1, 'strong'], ['RE', 'DL', 5, 1, 'strong'],
    ['WLB', 'LB', 2, 4.8, 'weak'], ['MLB', 'LB', 2, 4.8, 'strong'], NB, ...CB, ...SAF) },
  { id: 'nickel-335', name: 'Nickel 3-3-5', group: 'nickel', scheme: '3-4', slots: slots(
    ['LE', 'DL', 4, 1, 'weak'], ['NT', 'DL', 0, 1, 'middle'], ['RE', 'DL', 4, 1, 'strong'],
    ['LOLB', 'EDGE', 9, 1, 'weak'], ['ROLB', 'EDGE', 9, 1, 'strong'], ['LILB', 'LB', 0, 5, 'middle'], NB, ...CB, ...SAF) },
  { id: 'nickel-245', name: 'Nickel 2-4-5', group: 'nickel', scheme: '3-4', slots: slots(
    ['LE', 'DL', 3, 1, 'weak'], ['RE', 'DL', 3, 1, 'strong'], ['LOLB', 'EDGE', 7, 1, 'weak'], ['ROLB', 'EDGE', 7, 1, 'strong'],
    ['LILB', 'LB', 1, 4.8, 'weak'], ['RILB', 'LB', 1, 4.8, 'strong'], NB, ...CB, ...SAF) },
  { id: 'dime-416', name: 'Dime 4-1-6', group: 'dime', scheme: 'any', slots: slots(
    ['LE', 'DL', 5, 1, 'weak'], ['DT2', 'DL', 1, 1, 'weak'], ['DT1', 'DL', 3, 1, 'strong'], ['RE', 'DL', 5, 1, 'strong'],
    ['MLB', 'LB', 0, 5.2, 'middle'], NB, ['DB', 'DB', 0, 0, 'weak'], ...CB, ...SAF) },
  { id: 'dime-326', name: 'Dime 3-2-6', group: 'dime', scheme: 'any', slots: slots(
    ['LE', 'DL', 4, 1, 'weak'], ['NT', 'DL', 0, 1, 'middle'], ['RE', 'DL', 4, 1, 'strong'],
    ['LILB', 'LB', 2, 5, 'weak'], ['RILB', 'LB', 2, 5, 'strong'], NB, ['DB', 'DB', 0, 0, 'weak'], ...CB, ...SAF) },
  { id: 'gl-62', name: 'Goal Line 6-2', group: 'goalLine', scheme: 'any', slots: slots(
    ['LE', 'DL', 5, 1, 'weak'], ['DT2', 'DL', 2, 1, 'weak'], ['DT3', 'DL', 0, 1, 'middle'], ['DT1', 'DL', 2, 1, 'strong'], ['RE', 'DL', 5, 1, 'strong'],
    ['EDGE', 'EDGE', 9, 1, 'strong'], ['WLB', 'LB', 3, 3, 'weak'], ['SLB', 'LB', 3, 3, 'strong'], ...CB, ['FS', 'S', 0, 0, 'middle']) },
  { id: 'bear-46', name: 'Bear', group: 'base', scheme: 'any', slots: slots(
    ['LE', 'DL', 6, 1, 'weak'], ['DT2', 'DL', 2, 1, 'weak'], ['NT', 'DL', 0, 1, 'middle'], ['DT1', 'DL', 2, 1, 'strong'],
    ['SLB', 'LB', 9, 1, 'strong'], ['WLB', 'LB', 5, 4.2, 'strong'], ['MLB', 'LB', 1, 4.5, 'weak'], ['SS', 'S', 7, 5, 'strong'], ...CB, ['FS', 'S', 0, 0, 'middle']) },
];
