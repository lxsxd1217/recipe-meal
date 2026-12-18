// load featured recipes from our own API and show them in a Swiper slider
function loadFeatured() {
    console.log('Attempting to load featured recipes');

    fetch('/api/recipes?limit=8')
        .then((res) => res.json())
        .then((recipes) => {
            console.log('Featured JSON', recipes);
            const status = document.getElementById('homeStatus');
            const wrap = document.getElementById('slides');
            if (!Array.isArray(recipes) || recipes.length === 0) {
                status.textContent = 'No featured recipes right now. Try the Finder.';
                return;
            }

            recipes.forEach((recipe) => {
                const slide = document.createElement('div');
                slide.setAttribute('class', 'swiper-slide');

                // clicking a slide searches the Finder for that dish
                const link = document.createElement('a');
                link.setAttribute('class', 'slide-card');
                link.setAttribute(
                    'href',
                    `finder.html?mode=name&q=${encodeURIComponent(recipe.name)}`,
                );

                const img = document.createElement('img');
                img.setAttribute('src', recipe.thumb + '/medium');
                img.setAttribute('alt', '');

                const caption = document.createElement('span');
                caption.textContent = recipe.name;

                link.appendChild(img);
                link.appendChild(caption);
                slide.appendChild(link);
                wrap.appendChild(slide);
            });

            status.textContent = '';
            document.querySelector('.slider').hidden = false;

            if (window.Swiper) {
                new Swiper('.swiper', {
                    loop: recipes.length > 4,
                    slidesPerView: 1,
                    spaceBetween: 12,
                    breakpoints: {
                        520: { slidesPerView: 2 },
                        860: { slidesPerView: 3 },
                    },
                    pagination: {
                        el: '.swiper-pagination',
                        clickable: true,
                    },
                    navigation: {
                        nextEl: '.swiper-button-next',
                        prevEl: '.swiper-button-prev',
                    },
                });
            }
        })
        .catch((err) => {
            console.log(err);
            document.getElementById('homeStatus').textContent =
                'Couldn’t load featured recipes. Try the Finder.';
        });
}

window.onload = loadFeatured;