/**
 * PixelRuler — Onboarding Logic
 * Handles step navigation and closes when complete.
 */

(() => {
  const steps = document.querySelectorAll('.step');
  const dots = document.querySelectorAll('.progress-dot');
  const nextBtn = document.getElementById('next-btn');
  const skipBtn = document.getElementById('skip-btn');

  let currentStep = 0;
  const totalSteps = steps.length;

  function showStep(index) {
    steps.forEach((s, i) => {
      s.classList.toggle('active', i === index);
    });
    dots.forEach((d, i) => {
      d.classList.toggle('active', i === index);
      d.setAttribute('aria-selected', i === index ? 'true' : 'false');
    });

    currentStep = index;

    // Update button text
    if (index === totalSteps - 1) {
      nextBtn.textContent = 'Start Measuring →';
    } else {
      nextBtn.textContent = 'Next →';
    }
  }

  nextBtn.addEventListener('click', () => {
    if (currentStep < totalSteps - 1) {
      showStep(currentStep + 1);
    } else {
      finishOnboarding();
    }
  });

  skipBtn.addEventListener('click', finishOnboarding);

  dots.forEach(dot => {
    dot.addEventListener('click', () => {
      showStep(parseInt(dot.dataset.step));
    });
  });

  // Keyboard navigation
  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'Enter') {
      if (currentStep < totalSteps - 1) {
        showStep(currentStep + 1);
      } else {
        finishOnboarding();
      }
    } else if (e.key === 'ArrowLeft') {
      if (currentStep > 0) showStep(currentStep - 1);
    } else if (e.key === 'Escape') {
      finishOnboarding();
    }
  });

  function finishOnboarding() {
    // Set install date for engagement tracking
    if (typeof EngagementTracker !== 'undefined') {
      EngagementTracker.setInstallDate().catch(() => {});
    }
    // Close tab — the extension is ready
    window.close();
  }

  // Initialize
  showStep(0);
})();
