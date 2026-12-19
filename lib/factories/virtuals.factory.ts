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
    // A child class can redefine a virtual of its parent: the child's one wins.
    const defined = new Set<string>();

    while (!isUndefined(parent.prototype)) {
      if (parent === Function.prototype) {
        break;
      }
      const virtuals = TypeMetadataStorage.getVirtualsMetadataByTarget(parent);

      virtuals.forEach(({ options, name, getter, setter }) => {
        if (defined.has(name)) {
          return;
        }
        defined.add(name);

        const virtual = schema.virtual(name, options);

        if (getter) {
          virtual.get(getter);
        }

        if (setter) {
          virtual.set(setter);
        }
      });

      parent = Object.getPrototypeOf(parent);
    }
  }
}
