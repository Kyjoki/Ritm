import { lazy, useState, type ComponentType } from 'react';

/**
 * A section whose code is fetched apart from the rest. Once it has arrived the section opens
 * at once, without the short fallback that `lazy` shows even for code that is already here.
 */
export function lazySection<Props extends object>(load: () => Promise<ComponentType<Props>>) {
  let ready: ComponentType<Props> | null = null;
  const fetchSection = async () => {
    ready = await load();
    return ready;
  };
  const Lazy = lazy(async () => ({
    default: await fetchSection(),
  })) as unknown as ComponentType<Props>;
  function Section(props: Props) {
    const [View] = useState(() => ready ?? Lazy);
    return <View {...props} />;
  }
  return Object.assign(Section, { preload: fetchSection });
}
