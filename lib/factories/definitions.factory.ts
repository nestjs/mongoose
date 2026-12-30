import { Type } from '@nestjs/common';
import * as mongoose from 'mongoose';
import { PropOptions } from '../decorators/index.js';
import { TypeMetadataStorage } from '../storages/type-metadata.storage.js';
import { isUndefined } from '../utils/shared.utils.js';
import { VirtualsFactory } from './virtuals.factory.js';

const BUILT_IN_TYPES: Function[] = [
  Boolean,
  Number,
  String,
  Map,
  Date,
  Buffer,
  BigInt,
];

export class DefinitionsFactory {
  private static readonly classesInProgress = new Set<unknown>();

  static createForClass(target: Type<unknown>): mongoose.SchemaDefinition {
    if (!target) {
      throw new Error(
        `Target class "${target}" passed in to the "DefinitionsFactory#createForClass()" method is "undefined".`,
      );
    }
    this.classesInProgress.add(target);
    try {
      return this.readDefinition(target);
    } finally {
      this.classesInProgress.delete(target);
    }
  }

  private static readDefinition(
    target: Type<unknown>,
  ): mongoose.SchemaDefinition {
    let schemaDefinition: mongoose.SchemaDefinition = {};
    let parent: Function = target;

    while (!isUndefined(parent.prototype)) {
      if (parent === Function.prototype) {
        break;
      }
      const schemaMetadata = TypeMetadataStorage.getSchemaMetadataByTarget(
        parent as Type<unknown>,
      );
      if (!schemaMetadata) {
        parent = Object.getPrototypeOf(parent);
        continue;
      }
      schemaMetadata.properties?.forEach((item) => {
        const options = this.inspectTypeDefinition(item.options as any);
        this.inspectRef(item.options as any);

        schemaDefinition = {
          [item.propertyKey]: options as any,
          ...schemaDefinition,
        };
      });
      parent = Object.getPrototypeOf(parent);
    }

    return schemaDefinition;
  }

  private static inspectTypeDefinition(
    optionsOrType: mongoose.SchemaTypeOptions<unknown> | Function,
  ): PropOptions | [PropOptions] | Function | mongoose.Schema {
    if (typeof optionsOrType === 'function') {
      if (this.isPrimitive(optionsOrType)) {
        return optionsOrType;
      } else if (this.isMongooseSchemaType(optionsOrType)) {
        return optionsOrType;
      }
      const isArrayConstructor = optionsOrType === Array;
      optionsOrType = this.resolveClass(optionsOrType);
      if (Array.isArray(optionsOrType) && !isArrayConstructor) {
        const options = { type: optionsOrType };
        this.inspectTypeDefinition(options);
        return options.type as [PropOptions];
      }
      if (this.classesInProgress.has(optionsOrType)) {
        return mongoose.Schema.Types.Mixed;
      }

      const schemaDefinition = this.createForClass(
        optionsOrType as Type<unknown>,
      );
      const schemaMetadata = TypeMetadataStorage.getSchemaMetadataByTarget(
        optionsOrType as Type<unknown>,
      );
      if (schemaMetadata?.options) {
        /**
         * When options are provided (e.g., `@Schema({ timestamps: true })`)
         * create a new nested schema for a subdocument
         * @ref https://mongoosejs.com/docs/subdocs.html
         **/

        return this.createNestedSchema(
          optionsOrType as Type<unknown>,
          schemaDefinition,
          schemaMetadata.options,
        );
      }
      return schemaDefinition;
    } else if (
      typeof optionsOrType.type === 'function' ||
      (Array.isArray(optionsOrType.type) &&
        typeof optionsOrType.type[0] === 'function')
    ) {
      const type = this.inspectTypeDefinition(optionsOrType.type);
      // Mongoose reads a plain object that has a "type" key as the options
      // of a single type, so a class with a "type" property needs a schema.
      optionsOrType.type =
        'type' in type && !(type instanceof mongoose.Schema)
          ? this.createNestedSchema(
              this.resolveClass(optionsOrType.type as Function),
              type as mongoose.SchemaDefinition,
            )
          : type;
      if (optionsOrType.of) {
        optionsOrType.of = this.inspectNestedType(optionsOrType.of) as any;
      }
      return optionsOrType;
    } else if (Array.isArray(optionsOrType.type)) {
      // The items are not a class but can hold one:
      // `{ type: [{ type: ChildClass }] }` or `{ type: [[ChildClass]] }`
      optionsOrType.type = this.inspectNestedType(optionsOrType.type) as any;
      return optionsOrType;
    } else if (Array.isArray(optionsOrType)) {
      return optionsOrType.length > 0
        ? [this.inspectTypeDefinition(optionsOrType[0])]
        : (optionsOrType as any);
    }
    return optionsOrType;
  }

  /**
   * A schema class can also be the type of the values of a map
   * (`{ type: Map, of: ChildClass }`) or sit deeper in an array
   * (`{ type: [{ type: ChildClass }] }`).
   * Only classes decorated with `@Schema()` are resolved. Anything else, such as
   * `Types.ObjectId`, is left for Mongoose to interpret.
   */
  private static inspectNestedType(of: unknown): unknown {
    if (typeof of === 'function') {
      if (!TypeMetadataStorage.getSchemaMetadataByTarget(of as Type<unknown>)) {
        return of;
      }
      const definition = this.inspectTypeDefinition(of);
      // Always a schema, as Mongoose reads a plain object that has a "type"
      // key (a class with a "type" property) as the options of a single type.
      return definition instanceof mongoose.Schema
        ? definition
        : this.createNestedSchema(
            of as Type<unknown>,
            definition as mongoose.SchemaDefinition,
          );
    }
    if (Array.isArray(of)) {
      return of.map((item) => this.inspectNestedType(item));
    }
    if (of && typeof of === 'object' && !(of instanceof mongoose.Schema)) {
      const options = of as mongoose.SchemaTypeOptions<unknown>;
      if (options.type) {
        options.type = this.inspectNestedType(options.type) as any;
      }
      if (options.of) {
        options.of = this.inspectNestedType(options.of) as any;
      }
    }
    return of;
  }

  private static createNestedSchema(
    target: Type<unknown>,
    definition: mongoose.SchemaDefinition,
    options?: mongoose.SchemaOptions,
  ): mongoose.Schema {
    const schema = new mongoose.Schema(definition, options) as mongoose.Schema;
    VirtualsFactory.inspect(target, schema);
    return schema;
  }

  private static inspectRef(
    optionsOrType: mongoose.SchemaTypeOptions<unknown> | Function,
  ) {
    if (!optionsOrType || typeof optionsOrType !== 'object') {
      return;
    }
    if (typeof optionsOrType?.ref === 'function') {
      try {
        const result = (optionsOrType.ref as Function)();
        if (typeof result?.name === 'string') {
          optionsOrType.ref = result.name;
        }
        optionsOrType.ref = optionsOrType.ref;
      } catch (err) {
        if (err instanceof TypeError) {
          if (!this.isClass(optionsOrType.ref as Function)) {
            // A dynamic ref, such as `ref: (doc) => doc.kind`, needs the
            // document that Mongoose calls it with when populating.
            return;
          }
          const refClassName = (optionsOrType.ref as Function)?.name;
          throw new Error(
            `Unsupported syntax: Class constructor "${refClassName}" cannot be invoked without 'new'. Make sure to wrap your class reference in an arrow function (for example, "ref: () => ${refClassName}").`,
          );
        }
        throw err;
      }
    } else if (Array.isArray(optionsOrType.type)) {
      if (optionsOrType.type.length > 0) {
        this.inspectRef(optionsOrType.type[0]);
      }
    }
  }

  /**
   * A class can be passed as is or wrapped in a function (`() => ChildClass`).
   */
  private static resolveClass(type: Function): Type<unknown> {
    return this.isClass(type) ? (type as Type<unknown>) : type();
  }

  private static isClass(type: Function) {
    return /^class[\s{]/.test(Function.prototype.toString.call(type));
  }

  private static isPrimitive(type: Function) {
    return BUILT_IN_TYPES.includes(type);
  }

  private static isMongooseSchemaType(type: Function) {
    if (!type || !type.prototype) {
      return false;
    }
    const prototype = Object.getPrototypeOf(type.prototype);
    return prototype && prototype.constructor === mongoose.SchemaType;
  }
}
