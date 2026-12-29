import {z} from 'zod';
export const promotionContent=z.object({
 companyId:z.literal('abstract-capital-group'),channel:z.enum(['instagram','facebook','email']),
 title:z.string().trim().min(1).max(120),text:z.string().trim().min(1).max(5000),
 subject:z.string().trim().max(200).default(''),assetId:z.string().max(150).nullable(),
 audienceTemplateId:z.string().max(150).nullable(),volume:z.number().int().min(1).max(100),
 sourceTaskId:z.string().uuid().nullable(),
}).strict();
export type PromotionContent=z.infer<typeof promotionContent>;
