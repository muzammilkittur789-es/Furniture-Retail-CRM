import { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/privacy', '/terms'],
        disallow: ['/admin', '/sales', '/super-admin', '/s/', '/quote/', '/api/'],
      },
    ],
  };
}
