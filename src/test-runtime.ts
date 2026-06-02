export type SyntheticRuntimeOptions = {
  variant?: "webpack4" | "webpack5";
  chunkLoader?: boolean;
  publicPath?: string | undefined;
  modules?: Record<PropertyKey, SyntheticModuleDefinition>;
};

export type SyntheticModuleDefinition = {
  customFactory?: SyntheticModuleFactory;
  exports?: unknown;
  factoryError?: Error;
  factorySource?: string;
  factorySourceError?: Error;
  throwingExportGetters?: Record<PropertyKey, Error>;
};

export type SyntheticModuleRecord = {
  id: PropertyKey;
  exports: any;
  loaded: boolean;
  error?: unknown;
};

export type SyntheticModuleFactory = (
  module: SyntheticModuleRecord,
  exports: any,
  require: SyntheticWebpackRequire
) => unknown;

export type SyntheticWebpackRequire = {
  (moduleId: PropertyKey): any;
  m: Record<PropertyKey, SyntheticModuleFactory>;
  c: Record<PropertyKey, SyntheticModuleRecord>;
  e?: (chunkId: PropertyKey) => Promise<void[]>;
  d?: (
    exports: Record<PropertyKey, any>,
    definition: Record<PropertyKey, () => any>
  ) => void;
  u?: (chunkId: PropertyKey) => string;
  p?: string;
};

export type SyntheticRuntime = {
  variant: "webpack4" | "webpack5";
  require: SyntheticWebpackRequire;
  registerModule: (
    moduleId: PropertyKey,
    definition: SyntheticModuleDefinition
  ) => SyntheticModuleFactory;
};

export function createSyntheticRuntime(options: SyntheticRuntimeOptions = {}): SyntheticRuntime {
  const variant = options.variant ?? "webpack5";
  const factories: Record<PropertyKey, SyntheticModuleFactory> = {};
  const cache: Record<PropertyKey, SyntheticModuleRecord> = {};

  const require = ((moduleId: PropertyKey) => {
    if (cache[moduleId]?.loaded) {
      return cache[moduleId].exports;
    }

    const factory = factories[moduleId];
    if (factory == null) {
      throw new Error(`Synthetic module not found: ${String(moduleId)}`);
    }

    const module: SyntheticModuleRecord = {
      id: moduleId,
      exports: {},
      loaded: false
    };
    cache[moduleId] = module;

    try {
      factory(module, module.exports, require);
      module.loaded = true;
      return module.exports;
    } catch (error) {
      module.error = error;
      throw error;
    }
  }) as SyntheticWebpackRequire;

  require.m = factories;
  require.c = cache;

  if (options.chunkLoader !== false) {
    require.e = async () => [];
  }

  require.d = (exports, definition) => {
    for (const key of Reflect.ownKeys(definition)) {
      const getter = definition[key];
      if (getter == null) {
        continue;
      }

      if (!Object.prototype.hasOwnProperty.call(exports, key)) {
        Object.defineProperty(exports, key, {
          configurable: true,
          enumerable: true,
          get: getter
        });
      }
    }
  };

  require.u = chunkId => `${String(chunkId)}.js`;

  if ("publicPath" in options) {
    if (options.publicPath !== undefined) {
      require.p = options.publicPath;
    }
  } else {
    require.p = variant === "webpack5" ? "/assets/" : "";
  }

  const registerModule = (
    moduleId: PropertyKey,
    definition: SyntheticModuleDefinition
  ) => {
    const factory: SyntheticModuleFactory = definition.customFactory ?? (module => {
      if (definition.factoryError) {
        throw definition.factoryError;
      }

      module.exports = createExports(definition);
      return undefined;
    });

    Object.defineProperty(factory, "name", {
      configurable: true,
      value: String(moduleId)
    });

    if (definition.factorySource != null || definition.factorySourceError != null) {
      Object.defineProperty(factory, "toString", {
        configurable: true,
        value() {
          if (definition.factorySourceError) {
            throw definition.factorySourceError;
          }

          return definition.factorySource;
        }
      });
    }

    require.m[moduleId] = factory;
    return factory;
  };

  for (const moduleId of Reflect.ownKeys(options.modules ?? {})) {
    const definition = options.modules?.[moduleId];
    if (definition != null) {
      registerModule(moduleId, definition);
    }
  }

  return {
    variant,
    require,
    registerModule
  };
}

function createExports(definition: SyntheticModuleDefinition) {
  const base =
    definition.exports !== undefined
      ? cloneExportValue(definition.exports)
      : {};

  if (definition.throwingExportGetters == null) {
    return base;
  }

  const target = isObjectLike(base) ? base : {};
  for (const key of Reflect.ownKeys(definition.throwingExportGetters)) {
    const error = definition.throwingExportGetters[key];
    Object.defineProperty(target, key, {
      configurable: true,
      enumerable: true,
      get() {
        throw error;
      }
    });
  }

  return target;
}

function cloneExportValue(value: unknown) {
  if (!isObjectLike(value)) {
    return value;
  }

  if (value === globalThis) {
    return value;
  }

  if (typeof value === "function") {
    return value;
  }

  return Array.isArray(value) ? [...value] : { ...value };
}

function isObjectLike(value: unknown): value is Record<PropertyKey, any> {
  return (typeof value === "object" && value !== null) || typeof value === "function";
}
