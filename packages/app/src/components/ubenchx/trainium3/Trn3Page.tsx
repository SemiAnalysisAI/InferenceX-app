import { Fragment, type ReactNode } from 'react';

import { UbenchxHub } from '../UbenchxHub';
import { Trn3AnchorHold } from './Trn3AnchorHold';
import {
  type TRAINIUM3_PAGES,
  type TRAINIUM3_TESTS,
  type Trainium3MenuSlug,
  type Trainium3PageSlug,
  trainium3PageTests,
} from './tests';

type ListedTest = Exclude<(typeof TRAINIUM3_TESTS)[number], { unlisted: true }>;
type GroupOf<TPage extends Trainium3PageSlug> = Extract<
  (typeof TRAINIUM3_PAGES)[number],
  { slug: TPage }
>['group'];

/** The views a page draws: the listed views of the page's group. */
export type Trainium3PageTestSlug<TPage extends Trainium3PageSlug> = Extract<
  ListedTest,
  { group: GroupOf<TPage> }
>['slug'];

/** The frame of every Trainium3 page: the hub with its menu, then what the page draws. */
export function Trn3Shell({
  current,
  children,
}: {
  current: Trainium3MenuSlug;
  children: ReactNode;
}) {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <div className="flex flex-col gap-10" data-testid={`trainium3-page-${current}`}>
          {/* First, so that it reads where the anchored section stands before a view draws. */}
          <Trn3AnchorHold />
          <UbenchxHub hardware="trainium3" current={current} />
          {children}
        </div>
      </div>
    </main>
  );
}

/**
 * A page of the Trainium3 menu: the views of its group, one after another in the registry's
 * order. `views` must hold every view of the group, so a view added to the registry does not
 * compile until its page draws it.
 */
export function Trn3Page<TPage extends Trainium3PageSlug>({
  page,
  views,
}: {
  page: TPage;
  views: Record<Trainium3PageTestSlug<TPage>, ReactNode>;
}) {
  return (
    <Trn3Shell current={page}>
      {trainium3PageTests(page).map((slug) => (
        <Fragment key={slug}>{views[slug as Trainium3PageTestSlug<TPage>]}</Fragment>
      ))}
    </Trn3Shell>
  );
}
