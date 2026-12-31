// Reads Amazon product type JSON schemas: refs, field list for the agent, selector wrapping.
const { filterAttributeFields, sortRequiredFirst } = require('./marketplaceListingRules');

const SELECTORS = ['marketplace_id', 'language_tag'];

function resolveDef(schema, def, depth = 0) {
  if (!def || depth > 3) return def || {};
  const match = typeof def.$ref === 'string' ? def.$ref.match(/^#\/(\$defs|definitions)\/(.+)$/) : null;
  const target = match ? schema?.[match[1]]?.[match[2]] : null;
  return target ? resolveDef(schema, target, depth + 1) : def;
}

function hasSelector(def, name) {
  try {
    return JSON.stringify(def || null).includes(`"${name}"`);
  } catch {
    return false;
  }
}

/** Language tag the marketplace accepts for this language, e.g. en_AE and ar_AE on amazon.eg. */
function languageTag(schema, language) {
  const def = schema?.$defs?.language_tag || {};
  const allowed = Array.isArray(def.enum) ? def.enum.map(String) : [];
  const found = allowed.find((tag) => tag.toLowerCase().startsWith(`${language}_`));
  if (found) return found;
  return language === 'en' ? String(def.default || 'en_AE') : null;
}

function addSelectors(obj, def, selectors) {
  const out = { ...obj };
  if (hasSelector(def, 'marketplace_id') && !out.marketplace_id && selectors.marketplaceId) {
    out.marketplace_id = selectors.marketplaceId;
  }
  if (hasSelector(def, 'language_tag') && !out.language_tag && selectors.languageTag) {
    out.language_tag = selectors.languageTag;
  }
  return out;
}

function wrapValue(def, value, selectors) {
  const list = Array.isArray(value) ? value : [value];
  return list.map((item) => addSelectors(
    item && typeof item === 'object' && !Array.isArray(item) ? item : { value: item },
    def,
    selectors,
  ));
}

function optionsOf(schema, rawDef) {
  const def = resolveDef(schema, rawDef);
  const branches = [def, ...(def.anyOf || []), ...(def.oneOf || [])].map((item) => resolveDef(schema, item));
  const values = branches.flatMap((item) => (Array.isArray(item.enum) ? item.enum : []));
  // An anyOf with a free string next to the list means the list is only a suggestion.
  const open = branches.slice(1).some((item) => item.type === 'string' && !item.enum);
  return { values: [...new Set(values.map(String))], open };
}

function typeOf(schema, rawDef, hasOptions) {
  const def = resolveDef(schema, rawDef);
  if (hasOptions) return 'select';
  if (def.type === 'number' || def.type === 'integer') return 'number';
  if (def.type === 'boolean') return 'boolean';
  if (def.type === 'object' || def.type === 'array') return 'json';
  return 'text';
}

function schemaToFields(schema) {
  const props = schema?.properties && typeof schema.properties === 'object' ? schema.properties : {};
  const required = new Set(Array.isArray(schema?.required) ? schema.required : []);
  const fields = Object.entries(props).map(([key, rawDef]) => {
    const def = resolveDef(schema, rawDef);
    const item = def.type === 'array' ? resolveDef(schema, def.items) : def;
    const inner = item.properties && typeof item.properties === 'object' ? item.properties : null;
    const names = inner ? Object.keys(inner).filter((name) => !SELECTORS.includes(name)) : [];
    const valueDef = inner?.value || (inner ? null : item);
    const field = {
      key,
      label: String(def.title || key).slice(0, 120),
      required: required.has(key),
      localizable: hasSelector(def, 'language_tag'),
      multiple: def.type === 'array' && Number(def.maxUniqueItems ?? def.maxItems ?? 2) > 1,
    };
    const simple = valueDef && names.every((name) => name === 'value' || name === 'unit');
    if (simple) {
      const { values, open } = optionsOf(schema, valueDef);
      field.type = typeOf(schema, valueDef, values.length > 0 && !open);
      if (values.length) field.options = values;
      const units = inner?.unit ? optionsOf(schema, inner.unit).values : [];
      if (units.length) field.unitOptions = units;
      const maxLength = resolveDef(schema, valueDef).maxLength;
      if (maxLength) field.maxLength = maxLength;
    } else {
      // Nested value: tell the agent which parts the object needs and what each accepts.
      field.type = 'json';
      const itemRequired = new Set(Array.isArray(item.required) ? item.required : []);
      field.parts = names.slice(0, 20).map((name) => {
        const part = resolveDef(schema, inner[name]);
        const partItem = part.type === 'array' ? resolveDef(schema, part.items) : part;
        const nested = partItem.properties ? Object.keys(partItem.properties).filter((n) => !SELECTORS.includes(n)) : [];
        const source = partItem.properties?.value || partItem;
        return {
          key: name,
          type: part.type || 'string',
          required: itemRequired.has(name),
          ...(nested.length ? { keys: nested.slice(0, 20) } : {}),
          ...(optionsOf(schema, source).values.length ? { options: optionsOf(schema, source).values.slice(0, 40) } : {}),
        };
      });
    }
    return field;
  });
  return sortRequiredFirst(filterAttributeFields(fields));
}

module.exports = { resolveDef, hasSelector, languageTag, wrapValue, schemaToFields };
