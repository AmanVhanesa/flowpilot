import { INTERVALS, intervalName } from '@/lib/format';
import type { Plan } from '@/lib/types';
import { SelectField } from './ui';

/** Shows the faster schedules too, disabled, so people can see what a bigger plan adds. */
export function ScheduleField({ plan, value, error }: { plan: Plan; value: number; error?: string }) {
  return (
    <SelectField label="Audit schedule" name="intervalMinutes" defaultValue={value} error={error}>
      {INTERVALS.map((minutes) => {
        const locked = minutes < plan.minIntervalMinutes;
        return (
          <option key={minutes} value={minutes} disabled={locked}>
            {intervalName(minutes)}
            {locked && (minutes < 60 ? ' (Business)' : ' (Pro)')}
          </option>
        );
      })}
    </SelectField>
  );
}
