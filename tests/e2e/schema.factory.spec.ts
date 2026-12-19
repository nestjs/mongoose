import { vi } from 'vitest';
import { Prop, Schema, SchemaFactory, Virtual } from '../../lib/index.js';

@Schema({ validateBeforeSave: false, _id: true, autoIndex: true })
class ChildClass {
  @Prop()
  id: number;

  @Prop()
  name: string;
}

const getterFunctionMock = vi.fn();
const setterFunctionMock = vi.fn();

@Schema({
  validateBeforeSave: false,
  _id: true,
  autoIndex: true,
  timestamps: true,
})
class ExampleClass {
  @Prop({ required: true })
  children: ChildClass;

  @Prop([ChildClass])
  nodes: ChildClass[];

  @Prop()
  array: Array<any>;

  // see https://github.com/nestjs/mongoose/issues/839
  @Prop({ type: [ChildClass], required: true })
  anotherArray: ChildClass[];

  @Virtual({
    options: {
      localField: 'array',
      ref: 'ChildClass',
      foreignField: 'id',
    },
  })
  virtualPropsWithOptions: Array<ChildClass>;

  @Virtual({
    get: getterFunctionMock,
    set: setterFunctionMock,
  })
  virtualPropsWithGetterSetterFunctions: Array<ChildClass>;
}

describe('SchemaFactory', () => {
  it('should populate the schema options', () => {
    const schema = SchemaFactory.createForClass(ExampleClass) as any;

    expect(schema.$timestamps).toBeDefined();
    expect(schema.options).toEqual(
      expect.objectContaining({
        validateBeforeSave: false,
        _id: true,
        autoIndex: true,
        timestamps: true,
      }),
    );

    expect(schema.childSchemas[0].schema).toEqual(
      expect.objectContaining({
        options: expect.objectContaining({
          validateBeforeSave: false,
          _id: true,
          autoIndex: true,
        }),
      }),
    );
  });

  it('should add virtuals with corresponding options', () => {
    const {
      virtuals: { virtualPropsWithOptions },
    } = SchemaFactory.createForClass(ExampleClass) as any;

    expect(virtualPropsWithOptions).toEqual(
      expect.objectContaining({
        path: 'virtualPropsWithOptions',
        setters: [expect.any(Function)],
        getters: [],
        options: expect.objectContaining({
          localField: 'array',
          ref: 'ChildClass',
          foreignField: 'id',
        }),
      }),
    );
  });

  it('should add virtuals with corresponding getter and setter functions', () => {
    const {
      virtuals: { virtualPropsWithGetterSetterFunctions },
    } = SchemaFactory.createForClass(ExampleClass) as any;

    expect(virtualPropsWithGetterSetterFunctions).toEqual(
      expect.objectContaining({
        path: 'virtualPropsWithGetterSetterFunctions',
        setters: [setterFunctionMock],
        getters: [getterFunctionMock],
        options: {},
      }),
    );
  });

  it('should inherit virtuals from parent classes', () => {
    @Schema()
    class ChildClass extends ExampleClass {}
    const { virtuals } = SchemaFactory.createForClass(ChildClass) as any;

    expect(virtuals.virtualPropsWithOptions).toBeDefined();
    expect(virtuals.virtualPropsWithGetterSetterFunctions).toBeDefined();
  });

  it('should use the virtual of the child class when it redefines one of its parent', () => {
    @Schema()
    class ParentClass {
      @Prop()
      name: string;

      @Virtual({
        get: function (this: ParentClass) {
          return `parent ${this.name}`;
        },
      })
      label: string;
    }

    @Schema()
    class ChildClass extends ParentClass {
      @Virtual({
        get: function (this: ChildClass) {
          return `child ${this.name}`;
        },
      })
      declare label: string;
    }

    const schema = SchemaFactory.createForClass(ChildClass) as any;

    expect(schema.virtuals.label.getters).toHaveLength(1);
    expect(schema.virtuals.label.applyGetters(undefined, { name: 'Rex' })).toBe(
      'child Rex',
    );
  });

  it('should keep the getter or setter of the parent class when the child class does not define one', () => {
    const parentSetter = vi.fn();

    @Schema()
    class ParentClass {
      @Prop()
      name: string;

      @Virtual({ set: parentSetter })
      label: string;
    }

    @Schema()
    class ChildClass extends ParentClass {
      @Virtual({
        get: function (this: ChildClass) {
          return `child ${this.name}`;
        },
      })
      declare label: string;
    }

    const schema = SchemaFactory.createForClass(ChildClass) as any;

    expect(schema.virtuals.label.setters).toEqual([parentSetter]);
    expect(schema.virtuals.label.applyGetters(undefined, { name: 'Rex' })).toBe(
      'child Rex',
    );
  });

  it('should use the populate options of the child class when it redefines a virtual of its parent', () => {
    @Schema()
    class ParentClass {
      @Virtual({
        options: { ref: 'Parent', localField: 'a', foreignField: 'b' },
      })
      related: unknown;
    }

    @Schema()
    class ChildClass extends ParentClass {
      @Virtual({
        options: { ref: 'Child', localField: 'c', foreignField: 'd' },
      })
      declare related: unknown;
    }

    const schema = SchemaFactory.createForClass(ChildClass) as any;

    expect(schema.virtuals.related.options).toEqual(
      expect.objectContaining({
        ref: 'Child',
        localField: 'c',
        foreignField: 'd',
      }),
    );
  });
});
