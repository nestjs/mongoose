import { Type } from '@nestjs/common';
import * as mongoose from 'mongoose';
import { TypeMetadataStorage } from '../storages/type-metadata.storage.js';
import { isUndefined } from '../utils/shared.utils.js';

/**
 * @publicApi
 */
export class VirtualsFactory {
  static inspect<TClass = any>(
    target: Type<TClass>,
    schema: mongoose.Schema<TClass>,
  ): void {
    let parent = target;
    // A child class can redefine a virtual of its parent. For its options, its
    // getter and its setter, the class nearest to the target that defines one
    // wins, and the parent classes only add the ones that are still missing.
    const defined = new Map<
      string,
      { options: boolean; getter: boolean; setter: boolean }
    >();

    while (!isUndefined(parent.prototype)) {
      if (parent === Function.prototype) {
        break;
      }
      const virtuals = TypeMetadataStorage.getVirtualsMetadataByTarget(parent);

      virtuals.forEach(({ options, name, getter, setter }) => {
        const child = defined.get(name);
        const virtual = child?.options
          ? schema.virtualpath(name)!
          : schema.virtual(name, options);

        if (getter && !child?.getter) {
          virtual.get(getter);
        }

        if (setter && !child?.setter) {
          virtual.set(setter);
        }
      });
      virtuals.forEach(({ options, name, getter, setter }) => {
        const child = defined.get(name);
        defined.set(name, {
          options: !!child?.options || !!options,
          getter: !!child?.getter || !!getter,
          setter: !!child?.setter || !!setter,
        });
      });

      parent = Object.getPrototypeOf(parent);
    }
  }
}
