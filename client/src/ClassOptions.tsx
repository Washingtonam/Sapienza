import { classGroups, type ClassChoice } from './class-groups';
export function ClassOptions({
  classes,
  source,
  decision,
}: {
  classes: ClassChoice[];
  source?: ClassChoice;
  decision?: string;
}) {
  return (
    <>
      {classGroups(classes, source, decision).map(([label, items]) => (
        <optgroup key={label} label={label}>
          {items.map((c) => (
            <option key={c._id} value={c._id}>
              {[
                c.name,
                c.arm && 'Arm ' + c.arm,
                typeof c.schoolYearId === 'object' && c.schoolYearId?.name,
              ]
                .filter(Boolean)
                .join(' · ')}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}
