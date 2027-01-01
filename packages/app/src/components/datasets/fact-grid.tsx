import { Stat } from '@/components/ui/stat';

/** Size the row to the available column, including the narrower replay introduction. */
export function FactGrid({ items }: { items: readonly { label: string; value: string }[] }) {
  return (
    <div className="@container mt-4">
      <dl
        className={`grid grid-cols-2 gap-x-4 gap-y-3 ${items.length === 3 ? '@md:grid-cols-3' : '@2xl:grid-cols-4'}`}
      >
        {items.map((item, index) => (
          <Stat
            key={item.label}
            valueFirst
            label={item.label}
            value={item.value}
            valueClassName={`text-xl font-semibold tracking-heading whitespace-normal wrap-anywhere sm:text-2xl ${index === 0 ? 'text-brand' : 'text-foreground'}`}
            className="last:odd:col-span-2 @md:last:odd:col-span-1"
          />
        ))}
      </dl>
    </div>
  );
}
