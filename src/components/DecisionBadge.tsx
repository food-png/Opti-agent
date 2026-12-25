/** OK / WARN / VETO badge. A missing decision is shown as KEEP (keep current). */

import type { Decision } from '../lib/plan';

const CLASS: Record<Decision, string> = {
  OK: 'dec dec-ok',
  WARN: 'dec dec-warn',
  VETO: 'dec dec-veto',
};

export default function DecisionBadge({ decision }: { decision: Decision | null | undefined }) {
  if (decision === 'OK' || decision === 'WARN' || decision === 'VETO') {
    return <span className={CLASS[decision]}>{decision}</span>;
  }
  return <span className="dec dec-keep">KEEP</span>;
}
