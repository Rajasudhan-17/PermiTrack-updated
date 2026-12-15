import React from 'react';

export const HeroContent: React.FC = () => {
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="pt-font-sora text-3xl font-extrabold leading-[1.08] tracking-[-0.03em] text-white sm:text-4xl lg:text-[42px] xl:text-[48px]">
        <span className="pt-enter-line-1 block">Your Academic Journey.</span>
        <span
          className="pt-enter-line-2 mt-1 block bg-clip-text text-transparent"
          style={{
            backgroundImage: 'linear-gradient(135deg, #9871E8 0%, #CDB5FA 48%, #E8DCFF 100%)',
          }}
        >
          Made Simpler.
        </span>
      </h1>

      <p className="pt-enter-line-3 max-w-lg text-sm leading-relaxed text-[#B9B4C7] sm:text-[15px]">
        One intelligent platform to manage academic leave, on-duty requests, approvals, and
        institutional workflows.
      </p>
    </div>
  );
};
