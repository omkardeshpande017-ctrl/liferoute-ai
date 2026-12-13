import { z } from 'zod';

const optionalNumber = (min: number, max: number) => z.number().finite().min(min).max(max).optional();
const coordinates = z.object({ latitude: optionalNumber(-90,90), longitude: optionalNumber(-180,180) }).strict()
  .refine(value => (value.latitude === undefined) === (value.longitude === undefined),'Supply both coordinates or leave them blank');

const form = z.object({
  age:z.number().int().min(0).max(125).optional(),
  reference:z.string().trim().regex(/^[a-zA-Z0-9_-]{1,32}$/).optional(),
  description:z.string().trim().max(500).optional(),
  notes:z.string().trim().max(350).optional(),
  heartRate:optionalNumber(0,350),
  systolic:optionalNumber(0,300),
  diastolic:optionalNumber(0,250),
  oxygenSaturation:optionalNumber(0,100),
  respiratoryRate:optionalNumber(0,120),
  temperature:optionalNumber(15,60),
  location:coordinates.optional(),
}).strict().refine(value=>(value.systolic===undefined||value.diastolic===undefined||value.systolic>=value.diastolic),'Blood pressure values are inconsistent');

export function parseCaseIntake(value: unknown) {
  if(value===undefined)return undefined;
  const result=form.safeParse(value);
  if(!result.success)throw Object.assign(Error('Invalid fictional intake details. Check numeric ranges, reference, and coordinates.'),{status:400});
  return result.data;
}

export const rejectionReasons = ['Capacity unavailable','Capability unavailable','Receiving team unavailable','Resource verification required','Other operational reason'];
