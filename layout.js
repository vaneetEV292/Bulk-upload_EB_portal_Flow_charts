import mongoose from 'mongoose';

export const ClientLayoutSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  name: { type: String, required: true, default: "Client" },
  layout: [
    {
      type: { type: String },
      name: { type: String },
      id: { type: String },
      preDefiend: { type: Boolean, default: false },
      children: [
        {
          type: { type: String },
          name: { type: String },
          id: { type: String },
          preDefiend: { type: Boolean, default: false },
          children: [
            {
              type: { type: String },
              id: { type: String },
              name: { type: String },
              preDefiend: { type: Boolean, default: false },
              children: [
                {
                  type: { type: String },
                  id: { type: String },
                  name: { type: String },
                  preDefiend: { type: Boolean, default: false },
                  children: [
                    {
                      type: { type: String },
                      preDefiend: { type: Boolean, default: false },
                      field_type: { type: String },
                      speacialChar: { type: Boolean, default: false },
                      alphaNumeric: { type: Boolean, default: false },
                      field_lable: { type: String, default: "" },
                      isLocked: { type: Boolean, default: false },
                      lockType: { type: String, default: 3 },
                      value: { type: String, default: "" },
                      toolTip: { type: Boolean, default: false },
                      tipText: { type: String, default: "" },
                      unique: { type: Boolean, default: false },
                      decimalPlaces: { type: String, default: null },
                      maxDigits: { type: String, default: null },
                      pickliststep: [{
                        id: { type: String },
                        action_btns: { type: String },
                        deleteable: { type: Boolean },
                        value: { type: String },
                        label: { type: String },
                        field_name: { type: String },
                        field_type: { type: String }
                      }],
                      roundingOption: { type: String, default: null },
                      characterLimit: { type: Number },
                      defaultEnable: { type: Boolean, default: false },
                      required: { type: Boolean, default: false },
                      id: { type: String },
                      order: { type: Number, default: 100 }
                    }
                  ]
                }
              ]
            }
          ]
        }
      ]
    }
  ]
}, { timestamps: true })

const ClientLayout = mongoose.model('ClientLayout', ClientLayoutSchema);
export default ClientLayout;