document.addEventListener('DOMContentLoaded', () => {
    const menuToggle = document.getElementById('welcomeMenuToggle');
    const navActions = document.getElementById('welcomeNavActions');
    const aboutLink = document.querySelector('a[href="#about"]');
    const aboutSection = document.getElementById('about');
    const dots = Array.from(document.querySelectorAll('.sb-dot'));
    const featureItems = Array.from(document.querySelectorAll('.sb-feature-item'));

    if (menuToggle && navActions) {
        menuToggle.addEventListener('click', () => {
            const expanded = navActions.classList.toggle('is-open');
            menuToggle.setAttribute('aria-expanded', String(expanded));
        });
    }

    if (aboutLink && aboutSection) {
        aboutLink.addEventListener('click', (event) => {
            event.preventDefault();
            aboutSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
            if (navActions && navActions.classList.contains('is-open')) {
                navActions.classList.remove('is-open');
                if (menuToggle) {
                    menuToggle.setAttribute('aria-expanded', 'false');
                }
            }
        });
    }

    dots.forEach((dot, index) => {
        dot.addEventListener('click', () => {
            dots.forEach((d) => d.classList.remove('is-active'));
            dot.classList.add('is-active');

            featureItems.forEach((item) => item.classList.remove('is-highlighted'));
            if (index === 0 && featureItems[0]) {
                featureItems[0].classList.add('is-highlighted');
            } else if (index === 2 && featureItems[2]) {
                featureItems[2].classList.add('is-highlighted');
            }
        });
    });
});
