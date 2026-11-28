# A menu is named by its file, so its title is its path: _menus/whoami.md -> "~/whoami".
# The browser tab and SEO tags use it, so menus need no `title` (front matter can still set one).
Jekyll::Hooks.register :menus, :post_init do |doc|
  doc.data["title"] = "~/#{doc.basename_without_ext}"
end
