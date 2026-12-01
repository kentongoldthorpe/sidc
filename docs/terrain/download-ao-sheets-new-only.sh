#!/bin/sh
# USGS topo map vector sheets (7.5 minute) for the area of operations
# 35.125 to 35.540 N, 116.758 to 116.279 W (11S NU/NV). Run in Terminal from the folder to put them in.
# Only the 9 sheets the first download (35.1-35.6 N, 116.6-116.1 W) did not have.
curl -O https://prd-tnm.s3.amazonaws.com/StagedProducts/TopoMapVector/CA/Shape/VECTOR_Alvord_Mountain_West_CA_7_5_Min_Shape.zip
curl -O https://prd-tnm.s3.amazonaws.com/StagedProducts/TopoMapVector/CA/Shape/VECTOR_Coyote_Lake_CA_7_5_Min_Shape.zip
curl -O https://prd-tnm.s3.amazonaws.com/StagedProducts/TopoMapVector/CA/Shape/VECTOR_East_of_Goldstone_CA_7_5_Min_Shape.zip
curl -O https://prd-tnm.s3.amazonaws.com/StagedProducts/TopoMapVector/CA/Shape/VECTOR_Langford_Well_CA_7_5_Min_Shape.zip
curl -O https://prd-tnm.s3.amazonaws.com/StagedProducts/TopoMapVector/CA/Shape/VECTOR_Leach_Lake_CA_7_5_Min_Shape.zip
curl -O https://prd-tnm.s3.amazonaws.com/StagedProducts/TopoMapVector/CA/Shape/VECTOR_Leach_Spring_CA_7_5_Min_Shape.zip
curl -O https://prd-tnm.s3.amazonaws.com/StagedProducts/TopoMapVector/CA/Shape/VECTOR_Nelson_Lake_CA_7_5_Min_Shape.zip
curl -O https://prd-tnm.s3.amazonaws.com/StagedProducts/TopoMapVector/CA/Shape/VECTOR_Paradise_Range_CA_7_5_Min_Shape.zip
curl -O https://prd-tnm.s3.amazonaws.com/StagedProducts/TopoMapVector/CA/Shape/VECTOR_West_of_Drinkwater_Lake_CA_7_5_Min_Shape.zip
