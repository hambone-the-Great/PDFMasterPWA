var Animations = {

    ShowMobileFileExp: () => {

        Animations.ShowButtonsWrap();
        Animations.ScrollBtnWrapLeft();
        PageUI.BtnShowExplorer.innerHTML = "<";
        //PageUI.BtnShowExplorer.style.marginLeft = "90vw"; 
        //PageUI.FileExplorerContainer.style.width = "90vw"; 
        PageUI.BtnShowExplorer.removeEventListener("click", Animations.ShowMobileFileExp);
        PageUI.BtnShowExplorer.addEventListener("click", Animations.HideMobileFileExp);

        let startPoint = 0;
        let endPoint = window.innerWidth - PageUI.BtnShowExplorer.offsetWidth;

        function MoveRight(i) {

            PageUI.FileExplorerContainer.style.width = i + "px";
            PageUI.BtnShowExplorer.style.marginLeft = i + "px";
            PageUI.UploadWrap.style.width = (i - 18) + "px";


            setTimeout(() => {
                if (i >= endPoint) {
                    PageUI.FileExplorerContainer.dataset.hidden = false;
                    return;
                }

                i += 10;
                MoveRight(i);

            }, 1);
        }

        MoveRight(startPoint);

    },

    HideMobileFileExp: () => {
        PageUI.BtnShowExplorer.innerHTML = ">";
        Animations.HideButtonsWrap();
        //PageUI.FileExplorerContainer.style.width = "0"; 
        //PageUI.BtnShowExplorer.style.marginLeft = "0"; 
        PageUI.BtnShowExplorer.removeEventListener("click", Animations.HideMobileFileExp);
        PageUI.BtnShowExplorer.addEventListener("click", Animations.ShowMobileFileExp);

        let startPoint = PageUI.FileExplorerContainer.style.width.replace("px", "");
        let endPoint = 0;

        function MoveLeft(i) {

            PageUI.FileExplorerContainer.style.width = i + "px";
            PageUI.BtnShowExplorer.style.marginLeft = i + "px";
            PageUI.UploadWrap.style.width = i + "px";

            setTimeout(() => {

                if (i <= endPoint) {
                    PageUI.FileExplorerContainer.dataset.hidden = true;
                    return;
                }

                i -= 10;
                MoveLeft(i);

            }, 1);

        }


        MoveLeft(startPoint);

    },

    SidePanelHeight: 0,

    ShowSidePanel: () => {

        PageUI.BtnPnlFlasher.removeEventListener("click", Animations.ShowSidePanel);
        PageUI.BtnPnlFlasher.addEventListener("click", Animations.HideSidePanel);

        let startPoint = 0;
        let endPoint = Animations.SidePanelHeight;
        PageUI.SidePanel.style.visibility = "visible";
        PageUI.SidePanel.style.display = "block";


        function MoveDown(i) {

            PageUI.SidePanel.style.height = i + "px";

            if (i >= endPoint) {
                return;
            }

            setTimeout(() => {
                i += 10;
                MoveDown(i);
            }, 1);
        }

        MoveDown(startPoint);
    },

    HideSidePanel: () => {

        PageUI.BtnPnlFlasher.removeEventListener("click", Animations.HideSidePanel);
        PageUI.BtnPnlFlasher.addEventListener("click", Animations.ShowSidePanel);

        let startPoint = PageUI.SidePanel.offsetHeight;
        let endPoint = 0;

        function MoveUp(i) {

            PageUI.SidePanel.style.height = i + "px";

            if (i <= endPoint) {
                PageUI.SidePanel.style.display = "none";
                return;
            }

            setTimeout(() => {
                i -= 10;
                MoveUp(i);
            }, 1);
        }



        MoveUp(startPoint);

    },

    ShowButtonsWrap: (e) => {

        let startingPoint = (PageUI.ButtonsWrap.offsetHeight * -1);
        let endingPoint = 20;

        function MoveUp(i) {

            PageUI.ButtonsWrap.style.bottom = i + "px";

            window.setTimeout(e => {

                if (i >= endingPoint) {
                    PageUI.ButtonsWrap.dataset.hidden = false;
                    PageUI.BtnFlasher.innerHTML = "˅";
                    PageUI.BtnFlasher.style.opacity = "1";
                    return;
                }
                i += 5;
                MoveUp(i);
            }, 1);
        }

        MoveUp(startingPoint);


    },

    HideButtonsWrap: (e) => {


        let startingPoint = 25;
        let endingPoint = (PageUI.ButtonsWrap.offsetHeight * -1);


        function MoveDown(i) {

            PageUI.ButtonsWrap.style.bottom = i + "px";

            window.setTimeout(e => {

                if (i <= endingPoint) {
                    PageUI.BtnFlasher.innerHTML = "^";
                    PageUI.ButtonsWrap.dataset.hidden = true;
                    PageUI.BtnFlasher.style.opacity = "0.5";
                    return;
                }

                i -= 5;
                MoveDown(i);
            }, 1);
        }

        MoveDown(startingPoint);
    },

    ToggleButtonsWrap: (e) => {

        if (PageUI.ButtonsWrap.dataset.hidden === "true") {

            Animations.ShowButtonsWrap(e);

        }
        else {

            Animations.HideButtonsWrap(e);

        }


    },

    ScrollBtnWrapRight: () => {


        let startPos = 0;
        let endPos = PageUI.ButtonsWrap.scrollWidth - PageUI.ButtonsWrap.clientWidth;

        function ScrollRight(i) {


            if (i >= endPos) {
                return;
            }

            PageUI.ButtonsWrap.scrollLeft = i;
            i += 2;

            setTimeout(() => {
                ScrollRight(i);
            }, 1);

        }

        ScrollRight(startPos);
    },

    ScrollBtnWrapLeft: () => {

        let startPos = PageUI.ButtonsWrap.scrollLeft;
        let endPos = 0;

        function ScrollLeft(i) {

            if (i <= endPos) {
                return;
            }
            PageUI.ButtonsWrap.scrollLeft = i;
            i -= 2;

            setTimeout(() => {
                ScrollLeft(i);
            }, 1);
        }

        ScrollLeft(startPos);
    },

    CenterElement: (el) => {

        let pageWidth = window.innerWidth;
        let pageHeight = window.innerHeight;

        let width = el.offsetWidth;
        let height = el.offsetHeight;

        let left = (pageWidth - width) / 2;
        let top = (pageHeight - height) / 2;

        el.style.left = left + "px";
        el.style.top = top + "px";
        el.style.marginLeft = "0";
        el.style.marginTop = "0";

    },

    CenterElementHorizontal: (el) => {

        let pageWidth = el.parentNode.offsetWidth;

        let width = el.offsetWidth;

        let left = (pageWidth - width) / 2;

        let pos = el.parentNode.getBoundingClientRect();
        let leftPos = pos.left;
        let px = leftPos + left;
        el.style.left = px + "px";
        el.style.marginLeft = "0";
    },

    CenterElementVertical: (el) => {

        let pageHeight = window.innerHeight;

        let height = el.offsetHeight;

        let top = (pageHeight - height) / 2;

        el.style.top = top + "px";
        el.style.marginTop = "0";
    },

    ForceElementToBottom: (el) => {

        el.style.bottom = el.offsetHeight * -1 + "px";

    },

}; 