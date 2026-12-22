'use client';

import dynamic from 'next/dynamic';

export const NewsChart = dynamic(() => import('./news-chart').then((module) => module.NewsChart));
