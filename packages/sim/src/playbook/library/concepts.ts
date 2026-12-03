import type { RouteName } from '../routes.js';
import type { Beat } from '../situations.js';
import type { FormationFamily, OffensePlay, RunConcept } from '../schema.js';

export type Role = 'S1' | 'S2' | 'S3' | 'W1' | 'W2' | 'B' | 'B2' | 'TE' | 'TE2';
export type Family = NonNullable<OffensePlay['family']>;
export interface Needs { back?: boolean; fb?: boolean; under?: boolean; gun?: boolean; backWeak?: boolean;
  /** Allowed formation families, tried in this order. */ families?: FormationFamily[];
  /** Allowed formation families, no order of preference. */ only?: FormationFamily[] }
export interface PassConcept {
  id: string; name: string; family: Family; routes: Partial<Record<Role, { route: RouteName; depth?: number }>>;
  reads: Role[]; dropSteps: 0 | 3 | 5; protection?: 'slide' | 'man' | 'max'; tags: OffensePlay['tags']; beats: Beat[];
  needs: Needs; playAction?: OffensePlay['playAction']; screen?: { role: Role; kind: 'rb' | 'wr' | 'te'; release?: number }; maxForms?: number;
}
export interface RunConceptDef {
  id: string; name: string; family: 'run' | 'shortYardage'; scheme: RunConcept; side: 'strong' | 'weak' | 'middle'; carrier: 'RB' | 'FB' | 'QB';
  needs: Needs; beats: Beat[]; maxForms?: number;
}
