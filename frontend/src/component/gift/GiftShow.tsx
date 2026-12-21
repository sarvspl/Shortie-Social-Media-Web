import React, { useEffect, useState } from "react";
import NewTitle from "../../extra/Title";
import { allGiftApi, deleteGift } from "../../store/giftSlice";
import { RootStore, useAppDispatch } from "@/store/store";
import TrashIcon from "../../assets/icons/trashIcon.svg";
import EditIcon from "../../assets/icons/EditBtn.svg";
import { useSelector } from "react-redux";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import CustomButton from "@/extra/Button";
import { openDialog } from "@/store/dialogSlice";
import Image from "next/image";
import { permissionError, warning } from "@/util/Alert";
import { Button, Menu, MenuItem } from "@mui/material";
import { baseURL } from "@/util/config";
import { IconEdit, IconTrash } from "@tabler/icons-react";
import NoImage from "../../assets/images/noImage.png";
import { usePermission } from "@/hooks/usePermission";

export default function GiftShow() {
    const dispatch = useAppDispatch();
    const { allGift, isLoading } = useSelector((state: RootStore) => state.gift);
    const { can } = usePermission();

    const canCreate = can("Gift", "Create");
    const canEdit = can("Gift", "Edit");
    const canDelete = can("Gift", "Delete");
    const canList = can("Gift", "List");

    const [data, setData] = useState<any>([]);
    const [activeSection, setActiveSection] = useState<string>("All");
    const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null);
    const open = Boolean(anchorEl);
    const sections = ["All", "Popular", "Luxury", "3D", "Privilege", "Backpack"];

    const resolveSection = (item: any) => {
        const cat = String(item?.category || "").trim();
        if (cat && cat.toLowerCase() !== "lucky") return cat;
        if (Number(item?.type) === 3) return "3D";
        const coin = Number(item?.coin || 0);
        if (coin >= 500) return "Luxury";
        return "Popular";
    };

    const filteredData = activeSection === "All"
        ? data
        : (data || []).filter((item: any) => resolveSection(item).toLowerCase() === activeSection.toLowerCase());


    const handleClick = (event: React.MouseEvent<HTMLElement>) => {
        setAnchorEl(event.currentTarget);
    };
    const handleClose = () => {
        setAnchorEl(null);
    };

    useEffect(() => {
        dispatch(allGiftApi());
    }, [dispatch]);

    useEffect(() => {
        setData(allGift);
    }, [allGift]);

    const handleDeleteGift = (item: any, gift: any) => {

        const data = warning();
        data
            .then((res) => {
                if (res) {
                    const payload: any = {
                        giftId: item?._id,
                        giftCategoryId: item?._id,
                    };
                    dispatch(deleteGift(payload));
                }
            })
            .catch((err) => console.log(err));
    };

    const handleOpenModel = (type: any) => {
        if (type === "svga") {
            dispatch(openDialog({ type: "svgaGift" }));
        } else {
            dispatch(openDialog({ type: "imageGift" }));
        }
        setAnchorEl(null);
    };

    const handleEditGift = (item, giftData) => {
        const giftSend = {
            giftAll: item,
            giftData: giftData,
        };
        const payload: any = {
            type: giftData?.type === 3 ? "svgaGift" : "imageGift",
            data: giftSend,
        };

        dispatch(openDialog(payload));
    };
    return (
        <div className="giftCategoryShow">
            <div className="row">
                <div className="col-12 col-lg-6 col-md-6 col-sm-12 ">
                    <NewTitle dayAnalyticsShow={false} titleShow={true} name={`Gift`} />
                </div>
                <div className="col-6 new-fake-btn d-flex justify-content-end align-items-center">
                    <div className="dashboardHeader primeHeader mb-3 p-0"></div>
                    {canCreate && (
                        <>
                            <Button
                                id="demo-customized-button"
                                aria-controls={open ? "demo-customized-menu" : undefined}
                                aria-haspopup="true"
                                className="newMuiButton"
                                aria-expanded={open ? "true" : undefined}
                                variant="contained"
                                disableElevation
                                onClick={handleClick}
                                endIcon={<KeyboardArrowDownIcon />}
                            >
                                New
                            </Button>
                            <Menu
                                id="demo-customized-menu"
                                MenuListProps={{
                                    "aria-labelledby": "demo-customized-button",
                                }}
                                anchorEl={anchorEl}
                                open={open}
                                onClose={handleClose}
                            >
                                <MenuItem onClick={() => handleOpenModel("svga")} disableRipple>
                                    SVGA/webp
                                </MenuItem>
                                <MenuItem
                                    onClick={() => handleOpenModel("imageGift")}
                                    disableRipple
                                >
                                    Image,GIF
                                </MenuItem>
                            </Menu>
                        </>
                    )}
                </div>
            </div>
            <div className="d-flex flex-wrap gap-2 mb-3">
                {sections.map((section) => {
                    const count = section === "All"
                        ? (data?.length || 0)
                        : (data || []).filter((item: any) => resolveSection(item).toLowerCase() === section.toLowerCase()).length;
                    const isActive = activeSection === section;
                    return (
                        <button
                            key={section}
                            type="button"
                            onClick={() => setActiveSection(section)}
                            style={{
                                padding: "6px 16px",
                                borderRadius: "20px",
                                border: isActive ? "1px solid #8f6df2" : "1px solid #d9d9e3",
                                background: isActive ? "linear-gradient(90deg, #8f6df2, #ec4899)" : "#fff",
                                color: isActive ? "#fff" : "#444",
                                fontWeight: isActive ? 700 : 500,
                                fontSize: "13px",
                                cursor: "pointer",
                            }}
                        >
                            {section} ({count})
                        </button>
                    );
                })}
            </div>
            <div className="giftCategoryBox">
                <div className="row">
                    {canList && (
                        filteredData?.length > 0 ? (
                            filteredData?.map((item: any, index: number) => {
                                const sectionLabel = resolveSection(item);
                                const giftName = item?.name ? String(item.name) : `${item?.coin || 0} Coin Gift`;
                                return (
                                    <div key={item?._id} className="col-12 col-sm-12 col-md-6 col-lg-4 col-xl-3 col-xxl-3">
                                        <div className="giftCategory">
                                            <div className="giftCategory-img">
                                                {item?.type === 3 ? (
                                                    <img
                                                        src={item?.svgaImage}
                                                        className="img-gift"
                                                        style={{
                                                            objectFit: "cover",
                                                            padding: "0px",
                                                        }}
                                                        onError={(e) => {
                                                            e.currentTarget.src = "/images/user.png";
                                                        }}
                                                    />
                                                ) : (
                                                    <img
                                                        src={item?.image}
                                                        className="img-gift"
                                                        onError={(e) => {
                                                            e.currentTarget.src = "/images/user.png";
                                                        }}
                                                    />
                                                )}

                                                <div style={{ marginTop: "12px", textAlign: "center" }}>
                                                    <div style={{ fontWeight: 700, fontSize: "14px", color: "#2d2a3d" }}>
                                                        {giftName}
                                                    </div>
                                                    <span
                                                        style={{
                                                            display: "inline-block",
                                                            marginTop: "4px",
                                                            padding: "2px 10px",
                                                            borderRadius: "12px",
                                                            fontSize: "11px",
                                                            fontWeight: 600,
                                                            backgroundColor: "#f0ecff",
                                                            color: "#6b4ce6",
                                                        }}
                                                    >
                                                        {sectionLabel}
                                                    </span>
                                                </div>
                                                <h5 style={{ margin: "10px 0px 14px" }}>
                                                    {item?.coin + " " + "Coin"}
                                                </h5>
                                                <div className="action-button">
                                                    {canEdit && (
                                                        <CustomButton
                                                            btnIcon={<IconEdit className="text-secondary icon-class" />}
                                                            onClick={() => handleEditGift(item, item)}
                                                        />
                                                    )}
                                                    {canDelete && (
                                                        <CustomButton
                                                            btnIcon={<IconTrash className="text-secondary icon-class" />}
                                                            onClick={() => handleDeleteGift(item, item)}
                                                        />
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })
                        ) : (
                            !isLoading && (
                                <div
                                    className="d-flex justify-content-center align-items-center"
                                    style={{ height: "70vh" }}
                                >
                                    <p className="mb-0">No Data Found</p>
                                </div>
                            )
                        )
                    )}
                </div>
            </div>
        </div>
    );
}
