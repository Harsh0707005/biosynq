'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { ArrowRight, ChevronLeft, ChevronRight, Play } from 'lucide-react';

interface Testimonial {
    id: number;
    name: string;
    age?: number;
    location?: string;
    image?: string;
    video?: string;
    text: string;
    rating: number;
}

const testimonials: Testimonial[] = [
    {
        id: 1,
        name: 'Priya S.',
        age: 28,
        location: 'Mumbai',
        image: '/testimonials/priya.jpg',
        text: 'I was struggling with low energy and poor sleep for months. After starting the 30-day pack, I noticed improvements within 2 weeks. My energy levels are so much better now!',
        rating: 5,
    },
    {
        id: 2,
        name: 'Rahul K.',
        age: 32,
        location: 'Delhi',
        video: '/testimonials/rahul.mp4',
        text: 'The personalized approach really worked for me. The supplements are easy to take and I love that everything is pre-measured. No more guessing!',
        rating: 5,
    },
    {
        id: 3,
        name: 'Ananya M.',
        age: 26,
        location: 'Bangalore',
        image: '/testimonials/ananya.jpg',
        text: 'As someone with PCOS, I was skeptical. But the hormonal support supplements have made such a difference. My cycles are more regular now.',
        rating: 5,
    },
    {
        id: 4,
        name: 'Vikram R.',
        age: 35,
        location: 'Pune',
        video: '/testimonials/vikram.mp4',
        text: 'The gut health improvements were amazing. I had been dealing with bloating for years, and within a month, it was significantly better.',
        rating: 5,
    },
    {
        id: 5,
        name: 'Meera P.',
        age: 30,
        location: 'Chennai',
        image: '/testimonials/meera.jpg',
        text: 'The WhatsApp support is incredible. Having experts available whenever I need them makes this journey so much easier. Highly recommend!',
        rating: 5,
    },
];

export default function TestimonialsPage() {
    const router = useRouter();
    const { user } = useAuth();
    const [currentIndex, setCurrentIndex] = useState(0);
    const [touchStart, setTouchStart] = useState(0);
    const [touchEnd, setTouchEnd] = useState(0);

    useEffect(() => {
        if (!user) {
            router.push('/');
            return;
        }
    }, [user]);

    const handlePrevious = () => {
        setCurrentIndex((prev) => (prev === 0 ? testimonials.length - 1 : prev - 1));
    };

    const handleNext = () => {
        setCurrentIndex((prev) => (prev === testimonials.length - 1 ? 0 : prev + 1));
    };

    const handleTouchStart = (e: React.TouchEvent) => {
        setTouchStart(e.targetTouches[0].clientX);
    };

    const handleTouchMove = (e: React.TouchEvent) => {
        setTouchEnd(e.targetTouches[0].clientX);
    };

    const handleTouchEnd = () => {
        if (!touchStart || !touchEnd) return;
        
        const distance = touchStart - touchEnd;
        const isLeftSwipe = distance > 50;
        const isRightSwipe = distance < -50;

        if (isLeftSwipe) {
            handleNext();
        }
        if (isRightSwipe) {
            handlePrevious();
        }
    };

    const currentTestimonial = testimonials[currentIndex];

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-cyan-50 pt-20 pb-20 overflow-x-hidden">
            <div className="container mx-auto px-4 py-8 max-w-4xl">
                <h2 className="text-3xl font-bold text-slate-900 mb-2 text-center">
                    Stories from People Who Started Exactly Where You Are
                </h2>

                {/* Testimonial Card */}
                <div 
                    className="bg-white rounded-3xl shadow-xl p-8 mb-8 relative overflow-hidden"
                    onTouchStart={handleTouchStart}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                >
                    {/* Media Section */}
                    <div className="relative w-full h-64 mb-6 rounded-2xl overflow-hidden bg-gradient-to-br from-teal-100 to-cyan-100">
                        {currentTestimonial.video ? (
                            <div className="relative w-full h-full flex items-center justify-center">
                                <video 
                                    className="w-full h-full object-cover"
                                    controls
                                    poster={currentTestimonial.image}
                                >
                                    <source src={currentTestimonial.video} type="video/mp4" />
                                    Your browser does not support the video tag.
                                </video>
                            </div>
                        ) : (
                            <div className="w-full h-full flex items-center justify-center">
                                {currentTestimonial.image ? (
                                    <img 
                                        src={currentTestimonial.image} 
                                        alt={currentTestimonial.name}
                                        className="w-full h-full object-cover"
                                        onError={(e) => {
                                            // Fallback to placeholder
                                            e.currentTarget.style.display = 'none';
                                        }}
                                    />
                                ) : (
                                    <div className="text-6xl">👤</div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Testimonial Content */}
                    <div className="text-center">
                        <div className="flex items-center justify-center gap-2 mb-2">
                            <h3 className="text-xl font-bold text-slate-900">{currentTestimonial.name}</h3>
                            {currentTestimonial.age && (
                                <span className="text-slate-500">, {currentTestimonial.age}</span>
                            )}
                        </div>
                        {currentTestimonial.location && (
                            <p className="text-slate-500 text-sm mb-4">{currentTestimonial.location}</p>
                        )}
                        
                        {/* Rating */}
                        <div className="flex items-center justify-center gap-1 mb-4">
                            {Array.from({ length: currentTestimonial.rating }).map((_, i) => (
                                <span key={i} className="text-yellow-400 text-xl">⭐</span>
                            ))}
                        </div>

                        {/* Testimonial Text */}
                        <p className="text-slate-700 text-lg leading-relaxed italic mb-6">
                            "{currentTestimonial.text}"
                        </p>
                    </div>

                    {/* Navigation Controls */}
                    <div className="flex items-center justify-center gap-4 mb-8">
                        <button
                            onClick={handlePrevious}
                            className="p-3 bg-white rounded-full shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1 border-2 border-teal-200"
                            aria-label="Previous testimonial"
                        >
                            <ChevronLeft className="w-6 h-6 text-teal-600" />
                        </button>

                        {/* Dots Indicator */}
                        <div className="flex gap-2">
                            {testimonials.map((_, index) => (
                                <button
                                    key={index}
                                    onClick={() => setCurrentIndex(index)}
                                    className={`w-3 h-3 rounded-full transition-all ${
                                        index === currentIndex
                                            ? 'bg-teal-500 w-8'
                                            : 'bg-slate-300'
                                    }`}
                                    aria-label={`Go to testimonial ${index + 1}`}
                                />
                            ))}
                        </div>

                        <button
                            onClick={handleNext}
                            className="p-3 bg-white rounded-full shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1 border-2 border-teal-200"
                            aria-label="Next testimonial"
                        >
                            <ChevronRight className="w-6 h-6 text-teal-600" />
                        </button>
                    </div>

                    {/* CTA Button */}
                    <button
                        onClick={() => router.push('/checkout/support')}
                        className="w-full py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white rounded-full font-bold text-lg shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1 flex items-center justify-center gap-2"
                    >
                        Your Expert Support System
                        <ArrowRight size={20} />
                    </button>
                </div>
            </div>
        </div>
    );
}

