import { useLayoutEffect, useRef, useState } from 'react';
import type { ClassChoice } from './class-groups';
import { classGroups } from './class-groups';
import './register-tree.css';

type Props = {
  classes: ClassChoice[];
  selected: ClassChoice;
  disabled: boolean;
  choose: (id: string) => void;
};

function Chevron() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="m6 3 5 5-5 5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function RegisterTree({ classes, selected, disabled, choose }: Props) {
  const section = (c: ClassChoice) => c.section?.trim() || 'Other classes';
  const level = (c: ClassChoice) => c.level?.trim() || c.name;
  const [opened, open] = useState(section(selected));
  const [grade, expand] = useState(level(selected));
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const tree = panel.current;
    const button = tree?.querySelector('[aria-current]');
    if (!tree || !button) return;
    const frame = tree.getBoundingClientRect();
    const bounds = button.getBoundingClientRect();
    if (bounds.bottom > frame.bottom)
      tree.scrollTop += bounds.bottom - frame.bottom + 12;
  }, [selected._id]);
  const sections = new Map<string, Map<string, ClassChoice[]>>();
  for (const [, group] of classGroups(classes)) {
    for (const c of group) {
      const levels =
        sections.get(section(c)) ?? new Map<string, ClassChoice[]>();
      levels.set(level(c), [...(levels.get(level(c)) ?? []), c]);
      sections.set(section(c), levels);
    }
  }
  function leaf(c: ClassChoice, label: string) {
    const current = selected._id === c._id;
    return (
      <button
        key={c._id}
        type="button"
        aria-current={current ? 'true' : undefined}
        disabled={disabled}
        onClick={() => {
          choose(c._id);
          if (window.matchMedia('(max-width: 950px)').matches)
            requestAnimationFrame(() =>
              document.getElementById('class-roster')?.focus(),
            );
        }}
      >
        <i aria-hidden="true" />
        <span>{label}</span>
        {current && <b aria-hidden="true">✓</b>}
      </button>
    );
  }
  return (
    <div
      ref={panel}
      role="group"
      className="register-tree"
      aria-label="Browse classes"
    >
      <div className="tree-heading">
        <strong>Classes</strong>
        <span>{classes.length} total</span>
      </div>
      {[...sections].map(([name, levels]) => {
        const active = opened === name;
        return (
          <div key={name}>
            <button
              type="button"
              className="tree-section"
              aria-expanded={active}
              onClick={() => {
                open(active ? '' : name);
                expand(section(selected) === name ? level(selected) : '');
              }}
            >
              <Chevron />
              <span>{name}</span>
              <small>{[...levels.values()].flat().length}</small>
            </button>
            {active && (
              <div className="tree-branch">
                {[...levels].map(([title, items]) => {
                  const first = items[0];
                  if (items.length === 1 && !first.arm)
                    return leaf(
                      first,
                      first.name === title || name === title
                        ? first.name
                        : title + ' · ' + first.name,
                    );
                  return (
                    <div key={title}>
                      <button
                        type="button"
                        aria-expanded={grade === title}
                        onClick={() => expand(grade === title ? '' : title)}
                      >
                        <Chevron />
                        <span>{title}</span>
                      </button>
                      {grade === title && (
                        <div className="tree-branch">
                          {items.map((c) =>
                            leaf(
                              c,
                              c.arm &&
                                items.filter((x) => x.arm === c.arm).length ===
                                  1
                                ? 'Arm ' + c.arm
                                : c.name,
                            ),
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
