import { z } from 'zod';
export const schemas = {
  pages: {
    home: z.object({
      "stats": z.array(z.object({
        "id": z.string(),
        "value": z.string(),
        "label": z.string()
      })),
      "promoBanners": z.array(z.object({
        "id": z.string(),
        "tag": z.string(),
        "tagColor": z.string(),
        "headline": z.string(),
        "subtext": z.string(),
        "cta": z.string(),
        "ctaHref": z.string(),
        "discount": z.string()
      })),
      "freeDelivery": z.object({
        "text": z.string(),
        "threshold": z.string(),
        "cta": z.string(),
        "ctaHref": z.string()
      }),
      "categories": z.object({
        "heading": z.string(),
        "subheading": z.string(),
        "items": z.array(z.object({
          "id": z.string(),
          "name": z.string(),
          "description": z.string(),
          "href": z.string(),
          "badge": z.string()
        }))
      }),
      "deals": z.object({
        "heading": z.string(),
        "subtext": z.string(),
        "viewAllHref": z.string(),
        "note": z.string(),
        "items": z.array(z.object({
          "id": z.string(),
          "badge": z.string(),
          "badgeColor": z.string(),
          "discount": z.string(),
          "name": z.string(),
          "description": z.string(),
          "salePrice": z.string(),
          "originalPrice": z.string()
        }))
      }),
      "promise": z.object({
        "heading": z.string(),
        "subtext": z.string(),
        "items": z.array(z.object({
          "id": z.string(),
          "icon": z.string(),
          "title": z.string(),
          "description": z.string()
        }))
      }),
      "cta": z.object({
        "heading": z.string(),
        "subtext": z.string(),
        "cta": z.string(),
        "ctaHref": z.string(),
        "supportText": z.string(),
        "supportSubtext": z.string()
      })
    })
  }
};
export type Schemas = typeof schemas;