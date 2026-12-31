import mongoose from 'mongoose';
import {
  CannotDetermineTypeError,
  DefinitionsFactory,
  Prop,
  raw,
  Schema,
  SchemaFactory,
  Virtual,
} from '../../lib/index.js';

@Schema()
class RefClass {
  @Prop()
  title: string;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: () => ExampleClass })
  host;
}

@Schema()
class ChildClass {
  @Prop()
  id: number;

  @Prop()
  name: string;
}

@Schema()
class ExampleClass {
  @Prop()
  objectId: mongoose.Schema.Types.ObjectId;

  @Prop({ required: true })
  name: string;

  @Prop()
  buffer: mongoose.Schema.Types.Buffer;

  @Prop()
  decimal: mongoose.Schema.Types.Decimal128;

  @Prop()
  mixed: mongoose.Schema.Types.Mixed;

  @Prop(
    raw({
      expires: 0,
      type: Date,
    }),
  )
  expiresAt: Date;

  @Prop()
  map: Map<any, any>;

  @Prop()
  isEnabled: boolean;

  @Prop()
  number: number;

  @Prop({
    type: [{ type: mongoose.Schema.Types.ObjectId, ref: () => RefClass }],
  })
  ref: RefClass[];

  @Prop({ required: true })
  child: ChildClass;

  @Prop({ type: () => ChildClass })
  child2: ChildClass;

  @Prop([ChildClass])
  nodes: ChildClass[];

  @Prop([raw({ custom: 'literal', object: true })])
  customArray: any;

  @Prop(raw({ custom: 'literal', object: true }))
  customObject: any;

  @Prop({ type: mongoose.Schema.Types.Mixed })
  any: any;

  @Prop()
  array: Array<any>;

  @Prop()
  bigint: bigint;
}

describe('DefinitionsFactory', () => {
  it('should generate a valid schema definition', () => {
    const definition = DefinitionsFactory.createForClass(ExampleClass);

    expect(Object.keys(definition)).toEqual([
      'objectId',
      'name',
      'buffer',
      'decimal',
      'mixed',
      'expiresAt',
      'map',
      'isEnabled',
      'number',
      'ref',
      'child',
      'child2',
      'nodes',
      'customArray',
      'customObject',
      'any',
      'array',
      'bigint',
    ]);
    expect(definition).toEqual({
      objectId: {
        type: mongoose.Schema.Types.ObjectId,
      },
      ref: {
        type: [
          {
            ref: 'RefClass',
            type: mongoose.Schema.Types.ObjectId,
          },
        ],
      },
      name: {
        required: true,
        type: String,
      },
      nodes: [
        {
          id: {
            type: Number,
          },
          name: {
            type: String,
          },
        },
      ],
      bigint: { type: BigInt },
      buffer: { type: mongoose.Schema.Types.Buffer },
      decimal: { type: mongoose.Schema.Types.Decimal128 },
      child: {
        required: true,
        type: {
          id: {
            type: Number,
          },
          name: {
            type: String,
          },
        },
      },
      child2: {
        type: {
          id: {
            type: Number,
          },
          name: {
            type: String,
          },
        },
      },
      any: { type: mongoose.Schema.Types.Mixed },
      array: { type: [] },
      customArray: [{ custom: 'literal', object: true }],
      customObject: { custom: 'literal', object: true },
      expiresAt: {
        expires: 0,
        type: Date,
      },
      isEnabled: {
        type: Boolean,
      },
      map: {
        type: Map,
      },
      mixed: { type: mongoose.Schema.Types.Mixed },
      number: { type: Number },
    });
  });

  it('should generate a valid schema definition (class reference) for cyclic deps', () => {
    const refClassDefinition = DefinitionsFactory.createForClass(RefClass);
    expect(refClassDefinition).toEqual({
      host: {
        ref: 'ExampleClass',
        type: mongoose.Schema.Types.ObjectId,
      },
      title: {
        type: String,
      },
    });
  });

  it('should resolve a class reference passed as the "of" option of a map', () => {
    @Schema()
    class MapHostClass {
      @Prop({ type: Map, of: ChildClass })
      children: Map<string, ChildClass>;
    }

    const definition = DefinitionsFactory.createForClass(MapHostClass);
    const { of } = definition.children as { of: mongoose.Schema };

    expect(of).toBeInstanceOf(mongoose.Schema);
    expect(of.path('id').instance).toBe('Number');
    expect(of.path('name').instance).toBe('String');

    const schema = new mongoose.Schema(definition);
    expect(schema.path('children').instance).toBe('Map');
    expect(schema.path('children.$*').instance).toBe('Embedded');
  });

  it('should resolve a class reference nested in the "of" option of a map', () => {
    @Schema()
    class MapHostClass {
      @Prop({ type: Map, of: [ChildClass] })
      lists: Map<string, ChildClass[]>;

      @Prop({ type: Map, of: { type: ChildClass, required: true } })
      children: Map<string, ChildClass>;

      @Prop({ type: Map, of: { type: Map, of: ChildClass } })
      groups: Map<string, Map<string, ChildClass>>;
    }

    const schema = new mongoose.Schema(
      DefinitionsFactory.createForClass(MapHostClass),
    );

    expect(schema.path('lists.$*').instance).toBe('Array');
    expect(schema.path('lists.$*').schema!.path('id').instance).toBe('Number');
    expect(schema.path('children.$*').instance).toBe('Embedded');
    expect(schema.path('children.$*').isRequired).toBe(true);
    expect(schema.path('groups.$*').instance).toBe('Map');
    expect(schema.path('groups.$*.$*').instance).toBe('Embedded');
  });

  it('should resolve a class with a "type" property passed as the "of" option of a map', () => {
    @Schema()
    class TypedChildClass {
      @Prop()
      type: string;

      @Prop()
      amount: number;
    }

    @Schema()
    class MapHostClass {
      @Prop({ type: Map, of: TypedChildClass })
      children: Map<string, TypedChildClass>;
    }

    const schema = new mongoose.Schema(
      DefinitionsFactory.createForClass(MapHostClass),
    );

    expect(schema.path('children.$*').instance).toBe('Embedded');
    expect(schema.path('children.$*').schema!.path('type').instance).toBe(
      'String',
    );
    expect(schema.path('children.$*').schema!.path('amount').instance).toBe(
      'Number',
    );
  });

  it('should add the virtuals of a class that becomes a nested schema', () => {
    @Schema({ _id: false })
    class PersonClass {
      @Prop()
      firstName: string;

      @Prop()
      lastName: string;

      @Virtual({
        get(this: PersonClass) {
          return `${this.firstName} ${this.lastName}`;
        },
      })
      fullName: string;
    }

    @Schema()
    class TagClass {
      @Prop()
      name: string;

      @Virtual({
        get(this: TagClass) {
          return `#${this.name}`;
        },
      })
      label: string;
    }

    @Schema()
    class ContactClass {
      @Prop()
      type: string;

      @Prop()
      value: string;

      @Virtual({
        get(this: ContactClass) {
          return `${this.type}: ${this.value}`;
        },
      })
      summary: string;
    }

    @Schema()
    class HostClass {
      @Prop()
      author: PersonClass;

      @Prop()
      contact: ContactClass;

      @Prop([PersonClass])
      editors: PersonClass[];

      @Prop({ type: Map, of: TagClass })
      tags: Map<string, TagClass>;
    }

    const HostModel = mongoose.model(
      'NestedVirtualsHost',
      new mongoose.Schema(DefinitionsFactory.createForClass(HostClass)),
    );
    const person = { firstName: 'Ada', lastName: 'Lovelace' };
    const host = new HostModel({
      author: person,
      contact: { type: 'email', value: 'a@b.c' },
      editors: [person],
      tags: { main: { name: 'math' } },
    }) as unknown as HostClass;

    expect(host.author.fullName).toBe('Ada Lovelace');
    expect(host.contact.summary).toBe('email: a@b.c');
    expect(host.editors[0].fullName).toBe('Ada Lovelace');
    expect(host.tags.get('main')!.label).toBe('#math');
  });

  it('should leave the "of" option of a map as is when it is not a schema class', () => {
    @Schema()
    class MapHostClass {
      @Prop({ type: Map, of: mongoose.Types.ObjectId })
      ids: Map<string, mongoose.Types.ObjectId>;

      @Prop({ type: Map, of: [mongoose.Types.Decimal128] })
      amounts: Map<string, mongoose.Types.Decimal128[]>;

      @Prop({ type: Map, of: String })
      labels: Map<string, string>;
    }

    const definition = DefinitionsFactory.createForClass(MapHostClass);

    expect(definition).toEqual({
      ids: { type: Map, of: mongoose.Types.ObjectId },
      amounts: { type: Map, of: [mongoose.Types.Decimal128] },
      labels: { type: Map, of: String },
    });
    const schema = new mongoose.Schema(definition);
    expect(schema.path('ids.$*').instance).toBe('ObjectId');
    expect(schema.path('labels.$*').instance).toBe('String');
  });

  it('should resolve a class reference nested in the items of an array type', () => {
    @Schema()
    class ArrayHostClass {
      @Prop({ type: [{ type: ChildClass, required: true }] })
      children: ChildClass[];

      @Prop({ type: [[ChildClass]] })
      matrix: ChildClass[][];

      @Prop({ type: [{ type: [ChildClass] }] })
      groups: ChildClass[][];
    }

    const schema = new mongoose.Schema(
      DefinitionsFactory.createForClass(ArrayHostClass),
    );

    expect(schema.path('children').instance).toBe('Array');
    expect(schema.path('children').schema!.path('id').instance).toBe('Number');
    expect(schema.path('children').schema!.path('name').instance).toBe(
      'String',
    );
    expect(schema.path('matrix.$').instance).toBe('Array');
    expect(schema.path('matrix.$').schema!.path('id').instance).toBe('Number');
    expect(schema.path('groups.$').instance).toBe('Array');
    expect(schema.path('groups.$').schema!.path('id').instance).toBe('Number');
  });

  it('should leave the items of an array type as is when they hold no schema class', () => {
    @Schema()
    class ArrayHostClass {
      @Prop({ type: [{ type: mongoose.Types.ObjectId }] })
      ids: mongoose.Types.ObjectId[];

      @Prop({ type: [[mongoose.Types.Decimal128]] })
      amounts: mongoose.Types.Decimal128[][];

      @Prop({ type: [{ type: String, enum: ['a', 'b'] }] })
      labels: string[];
    }

    const definition = DefinitionsFactory.createForClass(ArrayHostClass);

    expect(definition).toEqual({
      ids: { type: [{ type: mongoose.Types.ObjectId }] },
      amounts: { type: [[mongoose.Types.Decimal128]] },
      labels: { type: [{ type: String, enum: ['a', 'b'] }] },
    });
    const schema = new mongoose.Schema(definition);
    expect(schema.path('ids.$').instance).toBe('ObjectId');
    expect(schema.path('amounts.$.$').instance).toBe('Decimal128');
    expect(schema.path('labels.$').instance).toBe('String');
  });

  it('should read an array returned by a type function', () => {
    @Schema()
    class ArrayHostClass {
      @Prop({ type: () => [ChildClass] })
      children: ChildClass[];

      @Prop({ type: () => [{ type: ChildClass, required: true }] })
      requiredChildren: ChildClass[];

      @Prop({ type: () => [[ChildClass]] })
      matrix: ChildClass[][];

      @Prop({
        type: () => [
          { type: mongoose.Schema.Types.ObjectId, ref: () => RefClass },
        ],
      })
      refs: RefClass[];

      @Prop({ type: () => [String] })
      labels: string[];
    }

    const schema = new mongoose.Schema(
      DefinitionsFactory.createForClass(ArrayHostClass),
    );

    for (const path of ['children', 'requiredChildren', 'matrix.$']) {
      expect(schema.path(path).instance).toBe('Array');
      expect(schema.path(path).schema!.path('id').instance).toBe('Number');
      expect(schema.path(path).schema!.path('name').instance).toBe('String');
    }
    expect(schema.path('refs.$').instance).toBe('ObjectId');
    expect(schema.path('refs.$').options.ref).toBe('RefClass');
    expect(schema.path('labels.$').instance).toBe('String');
  });

  it('should resolve a class with a "type" property used as the type of a property', () => {
    @Schema()
    class TypedChildClass {
      @Prop()
      type: string;

      @Prop()
      amount: number;
    }

    @Schema()
    class HostClass {
      @Prop()
      child: TypedChildClass;

      @Prop({ type: TypedChildClass, required: true })
      requiredChild: TypedChildClass;
    }

    const schema = new mongoose.Schema(
      DefinitionsFactory.createForClass(HostClass),
    );

    expect(schema.path('child').instance).toBe('Embedded');
    expect(schema.path('child').schema!.path('type').instance).toBe('String');
    expect(schema.path('child').schema!.path('amount').instance).toBe('Number');
    expect(schema.path('requiredChild').instance).toBe('Embedded');
    expect(schema.path('requiredChild').isRequired).toBe(true);
  });

  it('should keep nested paths when a class with a "type" property is passed to @Prop() directly', () => {
    @Schema()
    class TypedChildClass {
      @Prop()
      type: string;

      @Prop()
      amount: number;
    }

    @Schema()
    class HostClass {
      @Prop(TypedChildClass)
      child: TypedChildClass;
    }

    const schema = new mongoose.Schema(
      DefinitionsFactory.createForClass(HostClass),
    );

    expect(Object.keys(schema.paths)).toEqual([
      'child.type',
      'child.amount',
      '_id',
    ]);
  });

  it('should not change the type of other properties when a constructor is passed to @Prop() directly', () => {
    @Schema()
    class HostClass {
      @Prop(String)
      name: string;

      @Prop()
      title: string;

      @Prop({ type: [{ type: String }] })
      tags: string[];
    }

    const schema = new mongoose.Schema(
      DefinitionsFactory.createForClass(HostClass),
    );

    expect(schema.path('name').instance).toBe('String');
    expect(schema.path('title').instance).toBe('String');
    expect(schema.path('tags')).not.toBeInstanceOf(
      mongoose.Schema.Types.DocumentArray,
    );
    expect(String).not.toHaveProperty('type');
  });

  it('should define a subdocument when a schema is passed to @Prop() directly', () => {
    @Schema()
    class NameClass {
      @Prop({ required: true })
      first: string;

      @Prop()
      age: number;
    }
    const NameSchema = SchemaFactory.createForClass(NameClass);

    @Schema()
    class HostClass {
      @Prop(NameSchema)
      name: NameClass;

      @Prop({ type: NameSchema })
      alias: NameClass;

      @Prop(new mongoose.Schema({ first: String }))
      nullable: NameClass | null;
    }

    const schema = new mongoose.Schema(
      DefinitionsFactory.createForClass(HostClass),
    );

    for (const path of ['name', 'alias', 'nullable']) {
      expect(schema.path(path)).toBeInstanceOf(
        mongoose.Schema.Types.Subdocument,
      );
    }
    expect(schema.path('name.first').options.required).toBe(true);
    expect(schema.path('name.age').instance).toBe('Number');
    expect(NameSchema).not.toHaveProperty('type');
  });

  it('should define many subdocuments when a schema is passed to @Prop() of an array or a map', () => {
    const CatSchema = new mongoose.Schema({ name: String });

    @Schema()
    class HostClass {
      @Prop(CatSchema)
      cats: { name: string }[];

      @Prop(CatSchema)
      kittens: mongoose.Types.DocumentArray<{ name: string }>;

      @Prop(CatSchema)
      catsByName: Map<string, { name: string }>;
    }

    const schema = new mongoose.Schema(
      DefinitionsFactory.createForClass(HostClass),
    );

    for (const path of ['cats', 'kittens']) {
      expect(schema.path(path)).toBeInstanceOf(
        mongoose.Schema.Types.DocumentArray,
      );
    }
    expect(schema.path('catsByName').instance).toBe('Map');
    expect(schema.path('catsByName.$*')).toBeInstanceOf(
      mongoose.Schema.Types.Subdocument,
    );
  });

  it('should throw an error when type is ambiguous', () => {
    try {
      class AmbiguousField {
        @Prop()
        randomField: object | null;
      }
      DefinitionsFactory.createForClass(AmbiguousField);
    } catch (err) {
      expect(err).toBeInstanceOf(CannotDetermineTypeError);
      expect((err as Error).message).toEqual(
        'Cannot determine a type for the "AmbiguousField.randomField" field (union/intersection/ambiguous type was used). Make sure your property is decorated with a "@Prop({ type: TYPE_HERE })" decorator.',
      );
    }
  });

  it('should leave a dynamic ref that reads the document for Mongoose to call', () => {
    const byArgument = (doc: { kind: string }) => doc.kind;
    const byContext = function (this: mongoose.Document) {
      return this.get('kind');
    };

    @Schema()
    class DynamicRefClass {
      @Prop()
      kind: string;

      @Prop({ type: mongoose.Schema.Types.ObjectId, ref: byArgument })
      target: mongoose.Types.ObjectId;

      @Prop({
        type: [{ type: mongoose.Schema.Types.ObjectId, ref: byContext }],
      })
      targets: mongoose.Types.ObjectId[];
    }

    expect(DefinitionsFactory.createForClass(DynamicRefClass)).toEqual({
      kind: { type: String },
      target: { type: mongoose.Schema.Types.ObjectId, ref: byArgument },
      targets: {
        type: [{ type: mongoose.Schema.Types.ObjectId, ref: byContext }],
      },
    });
  });

  it('should throw an error when a class is passed as a ref without an arrow function', () => {
    @Schema()
    class RefWithoutArrowFunction {
      @Prop({ type: mongoose.Schema.Types.ObjectId, ref: ChildClass })
      child: ChildClass;
    }

    expect(() =>
      DefinitionsFactory.createForClass(RefWithoutArrowFunction),
    ).toThrow(
      'Unsupported syntax: Class constructor "ChildClass" cannot be invoked without \'new\'. Make sure to wrap your class reference in an arrow function (for example, "ref: () => ChildClass").',
    );
  });

  it('should throw the same error for a minified class', () => {
    // Formatters add a space after "class", minifiers do not
    const MinifiedClass = new Function('return class{}')();

    @Schema()
    class RefToMinifiedClass {
      @Prop({ type: mongoose.Schema.Types.ObjectId, ref: MinifiedClass })
      child: unknown;
    }

    expect(() => DefinitionsFactory.createForClass(RefToMinifiedClass)).toThrow(
      'Unsupported syntax: Class constructor',
    );
  });
});
