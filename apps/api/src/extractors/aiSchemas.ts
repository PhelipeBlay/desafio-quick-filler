export const CARTAO_PONTO_JSON_SCHEMA = {
  type: "object",
  properties: {
    pages: {
      type: "array",
      items: {
        type: "object",
        properties: {
          page: { type: "integer" },
          days: {
            type: "array",
            items: {
              type: "object",
              properties: {
                date_raw: { type: "string" },
                punches: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      kind: { type: "string", enum: ["IN", "OUT"] },
                      time_raw: { type: "string" },
                      time_hhmm: { type: "string" },
                    },
                    required: ["kind", "time_raw", "time_hhmm"],
                    additionalProperties: false,
                  },
                },
                ocorrencias: { type: "string" },
              },
              required: ["date_raw", "punches", "ocorrencias"],
              additionalProperties: false,
            },
          },
          totais: {
            type: "array",
            items: {
              type: "object",
              properties: {
                label: { type: "string" },
                value: { type: "string" },
              },
              required: ["label", "value"],
              additionalProperties: false,
            },
          },
        },
        required: ["page", "days", "totais"],
        additionalProperties: false,
      },
    },
  },
  required: ["pages"],
  additionalProperties: false,
};

export const HOLERITE_JSON_SCHEMA = {
  type: "object",
  properties: {
    pages: {
      type: "array",
      items: {
        type: "object",
        properties: {
          page: { type: "integer" },
          year: { type: "string" },
          month: { type: "string" },
          fields: {
            type: "array",
            items: {
              type: "object",
              properties: {
                code: { type: "string" },
                label: { type: "string" },
                reference: { type: "string" },
                value: { type: "string" },
                tipo: { type: "string", enum: ["provento", "desconto"] },
              },
              required: ["code", "label", "reference", "value", "tipo"],
              additionalProperties: false,
            },
          },
          bases: {
            type: "array",
            items: {
              type: "object",
              properties: {
                label: { type: "string" },
                value: { type: "string" },
              },
              required: ["label", "value"],
              additionalProperties: false,
            },
          },
        },
        required: ["page", "year", "month", "fields", "bases"],
        additionalProperties: false,
      },
    },
  },
  required: ["pages"],
  additionalProperties: false,
};
