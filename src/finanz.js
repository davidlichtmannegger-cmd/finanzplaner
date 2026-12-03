// Finanzen nur lesen: Aus den vorhandenen Daten wird die Zusammenfassung für die Karte und für Arthur (PC) gebildet.
import { planGoals, potBalance, nextOccurrence } from './logic/schedule.js';

export function financeFromSnapshot(snap, todayYmd) {
  const balance = potBalance(snap.ledger || []);
  const reserve = Math.max(0, Number(snap.profile?.notfall) || 0);
  const plan = planGoals({ balance, todayYmd, rules: snap.savingsRules || [], goals: snap.goals || [], reserve });
  return {
    balance,
    nextGoal: plan[0] || null,
    nextPayday: nextOccurrence(snap.income || [], todayYmd)
  };
}
