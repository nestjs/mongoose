import * as mongoose from 'mongoose';
import { CannotDetermineTypeError } from '../errors/index.js';
import { RAW_OBJECT_DEFINITION } from '../mongoose.constants.js';
import { TypeMetadataStorage } from '../storages/type-metadata.storage.js';

const TYPE_METADATA_KEY = 'design:type';
/**
 * Interface defining property options that can be passed to `@Prop()` decorator.
 */
export type PropOptions<T = any> =
  | Partial<mongoose.SchemaDefinitionProperty<T>>
  | mongoose.SchemaType;

/**
 * @Prop decorator is used to mark a specific class property as a Mongoose property.
 * Only properties decorated with this decorator will be defined in the schema.
 * 
 * @publicApi
 */
export function Prop(options?: PropOptions): PropertyDecorator {
  return (target: object, propertyKey: string | symbol) => {
    options = (options || {}) as mongoose.SchemaTypeOptions<unknown>;

    const isRawDefinition = options[RAW_OBJECT_DEFINITION];
    // A type passed directly, as in `@Prop(String)` or `@Prop(CatSchema)`, needs
    // no "type" option. Setting it would write to the global `String` or to the
    // schema, and Mongoose reads a schema with a "type" key as a `Mixed` type.
    const isTypeReference =
      typeof options === 'function' || options instanceof mongoose.Schema;
    if (
      !options.type &&
      !Array.isArray(options) &&
      !isRawDefinition &&
      !isTypeReference
    ) {
      const type = Reflect.getMetadata(TYPE_METADATA_KEY, target, propertyKey);

      if (type === Array) {
        options.type = [];
      } else if (type && type !== Object) {
        options.type = type;
      } else {
        throw new CannotDetermineTypeError(
          target.constructor?.name,
          propertyKey as string,
        );
      }
    }

    TypeMetadataStorage.addPropertyMetadata({
      target: target.constructor,
      propertyKey: propertyKey as string,
      options: options as PropOptions,
    });
  };
}
