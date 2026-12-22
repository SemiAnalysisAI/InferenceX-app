'use client';

import { SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { usePathname } from 'next/navigation';
import { Fragment, type ReactNode, useContext, useState, useSyncExternalStore } from 'react';

import { type CalculatorUrlSeed, calculatorUrlSeed } from '@/components/calculator/url-seed';
import type { Model } from '@/lib/catalog/data-mappings';

interface CalculatorUrlSeedBoundaryProps {
  routeModel?: Model;
  children: (seed: CalculatorUrlSeed) => ReactNode;
}

const subscribeNoop = () => () => {};

export function CalculatorUrlSeedBoundary({
  routeModel,
  children,
}: CalculatorUrlSeedBoundaryProps) {
  const pathname = usePathname();
  // A client navigation renders its page before the address bar changes. The router's search
  // params are the opened URL's. useSearchParams would make static prerendering bail out.
  const searchParams = useContext(SearchParamsContext);
  const hydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const [seeds] = useState(() => {
    const path = calculatorUrlSeed(pathname, '', routeModel);
    if (searchParams !== null) {
      return { path, url: calculatorUrlSeed(pathname, searchParams.toString(), routeModel) };
    }
    const url =
      typeof window === 'undefined'
        ? path
        : calculatorUrlSeed(pathname, window.location.search, routeModel);
    return { path, url };
  });
  const seed = hydrated ? seeds.url : seeds.path;
  return <Fragment key={JSON.stringify(seed)}>{children(seed)}</Fragment>;
}
