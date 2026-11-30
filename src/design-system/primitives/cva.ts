export type VariantProps<T extends (...args: any[]) => string> = Parameters<T>[0] extends undefined ? {} : NonNullable<Parameters<T>[0]>;

export function createCva<TConfig extends {
  variants: Record<string, Record<string, string>>;
  defaultVariants: Record<string, string | boolean>;
}>(
  base: string,
  config: TConfig
) {
  type PropKeys = keyof TConfig['variants'];
  type Props = {
    [K in PropKeys]?: keyof TConfig['variants'][K] | boolean | string | number | null | undefined;
  } & { className?: string; [key: string]: any };

  return (props?: Props) => {
    const p = props || {};
    const classes = [base];
    for (const [key, variantMap] of Object.entries(config.variants)) {
      const val = p[key as keyof typeof p] ?? config.defaultVariants[key];
      if (val !== undefined && val !== null && variantMap[String(val)]) {
        classes.push(variantMap[String(val)]);
      }
    }
    if ((p as any).className) {
      classes.push((p as any).className);
    }
    return classes.filter(Boolean).join(' ');
  };
}
