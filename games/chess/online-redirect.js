const target = new URL('index.html', location.href);
target.search = location.search;
target.searchParams.set('modo', 'online');
location.replace(target);
