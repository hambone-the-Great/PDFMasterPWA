

PageUI.MenuUI = {

    ShowSubMenu: function (e) {

        //console.log(e);
        //console.log(this);

        this.querySelector("ul").classList.toggle("visible");
        this.classList.toggle("dark");

        if (this.classList.contains("dark")) {

            let submenus = document.querySelectorAll(".has_submenu");

            submenus.forEach((menu) => {
                menu.addEventListener("mouseenter", PageUI.MenuUI.ShowSubMenu);
            });

            document.querySelector("nav").addEventListener("mouseleave", () => {
                submenus.forEach((menu) => {
                    menu.removeEventListener("mouseenter", PageUI.MenuUI.ShowSubMenu);
                });
            });
        }

    },

    HideSubMenu: function(e) {
        //console.log(e);
        //console.log(this);
        this.querySelector("ul").classList.remove("visible");
        this.classList.remove("dark");
    }
}