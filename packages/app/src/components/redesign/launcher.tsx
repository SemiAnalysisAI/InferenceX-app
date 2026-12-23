'use client';

import { ArrowRight, ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { LandingTrackedLink } from '@/components/landing/landing-analytics';
import { track } from '@/lib/analytics/analytics';

export function ModelLauncher({
  label,
  action,
  choices,
}: {
  label: string;
  action: string;
  choices: { title: string; href: string }[];
}) {
  const [index, setIndex] = useState(0);
  return (
    <div className="ix-launcher">
      <label>
        <select
          aria-label={label}
          value={index}
          onChange={(event) => {
            setIndex(Number(event.target.value));
            track('landing_model_selected', { target: choices[Number(event.target.value)].title });
          }}
        >
          {choices.map(({ title }, i) => (
            <option key={title} value={i}>
              {title}
            </option>
          ))}
        </select>
        <ChevronDown aria-hidden size={18} />
      </label>
      <LandingTrackedLink
        className="ix-primary"
        href={choices[index].href}
        analyticsEvent="compare_agentx_model_clicked"
        appNavigation
      >
        {action}
        <ArrowRight aria-hidden size={18} />
      </LandingTrackedLink>
    </div>
  );
}
