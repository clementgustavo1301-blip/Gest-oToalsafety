// Tipos mínimos de TrainingCalendar.jsx para os módulos em TypeScript (hoje: src/totalsafety).
import type { ReactElement } from 'react';

export interface TrainingCalendarProps {
  companyId?: string;
  onUpdate?: () => void;
}

declare function TrainingCalendar(props: TrainingCalendarProps): ReactElement;
export default TrainingCalendar;
