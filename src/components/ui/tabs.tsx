import * as React from 'react';
import * as TabsPrimitive from '@rn-primitives/tabs';
import { cn } from '@/lib/utils';
import { TextClassContext } from '@/components/ui/text';

export const Tabs = TabsPrimitive.Root;

export function TabsList({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.List> & {
  className?: string;
}) {
  return (
    <TabsPrimitive.List
      className={cn(
        'flex-row items-center rounded-md border border-border bg-[#141416] p-1',
        className
      )}
      {...props}
    />
  );
}

export function TabsTrigger({
  className,
  value,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger> & {
  className?: string;
}) {
  const { value: activeValue } = TabsPrimitive.useRootContext();
  const isActive = activeValue === value;

  return (
    <TextClassContext.Provider
      value={cn(
        'text-xs font-medium',
        isActive ? 'text-primary-foreground font-semibold' : 'text-muted-foreground'
      )}
    >
      <TabsPrimitive.Trigger
        value={value}
        className={cn(
          'flex-1 items-center justify-center rounded-sm py-2 px-3',
          isActive && 'bg-primary',
          className
        )}
        {...props}
      />
    </TextClassContext.Provider>
  );
}

export function TabsContent({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content> & {
  className?: string;
}) {
  return <TabsPrimitive.Content className={cn('mt-3', className)} {...props} />;
}
