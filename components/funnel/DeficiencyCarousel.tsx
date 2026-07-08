'use client';

import { Swiper, SwiperSlide } from 'swiper/react';
import { Pagination } from 'swiper/modules';
import type { DeficiencyForUI } from '@/lib/assessment/preliminaryLlmPack';
import DeficiencyCard from '@/components/funnel/DeficiencyCard';

import 'swiper/css';
import 'swiper/css/pagination';

const PRIMARY_ORANGE = '#FF4800';

export default function DeficiencyCarousel({ deficiencies }: { deficiencies: DeficiencyForUI[] }) {
    return (
        <div className="uv-deficiency-carousel" style={{ paddingBottom: 28 }}>
            <style>{`
                .uv-deficiency-carousel .swiper-pagination-bullet {
                    background: #CCC;
                    opacity: 1;
                }
                .uv-deficiency-carousel .swiper-pagination-bullet-active {
                    background: ${PRIMARY_ORANGE};
                }
                .uv-deficiency-carousel .swiper-slide {
                    height: auto;
                }
            `}</style>
            <Swiper
                modules={[Pagination]}
                spaceBetween={16}
                slidesPerView={1.08}
                pagination={{ clickable: true }}
                breakpoints={{
                    640: { slidesPerView: 1.35 },
                    768: { slidesPerView: 2.1 },
                }}
            >
                {deficiencies.map((def) => (
                    <SwiperSlide key={def.name}>
                        <DeficiencyCard def={def} />
                    </SwiperSlide>
                ))}
            </Swiper>
        </div>
    );
}
